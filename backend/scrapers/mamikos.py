"""Mamikos: list rooms inside a bbox through the site's own search page, then read each room page.

The list API response is encrypted, so the list step drives the real search page in Playwright and
reads the decrypted results from its Vuex store. Room pages embed `var detail = {...}` in HTML, so
detail fetching is plain HTTP.
"""
import json
import threading
import re
from concurrent.futures import ThreadPoolExecutor

from .. import db
from ..facilities import normalize_labels, from_text
from ..geo import bbox, haversine_m
from .base import Blocked, CACHE_TTL_S, check_block, checked_html, http_client, polite_sleep

GENDER = {0: "campur", 1: "putra", 2: "putri"}
MAX_PAGES = 15  # 20 rooms per page

_STORE_JS = """() => { let e = document.querySelector('.kost-rc__content');
  while (e && !e.__vue__) e = e.parentElement; return !!e; }"""

_FETCH_JS = """async ([bb, gender, price, offset]) => {
  let e = document.querySelector('.kost-rc__content');
  while (e && !e.__vue__) e = e.parentElement;
  const s = e.__vue__.$store;
  s.commit('setLocation', bb);
  const f = JSON.parse(JSON.stringify(s.state.params.filters));
  f.gender = gender; f.price_range = price; f.rent_type = 2;
  s.commit('setFilter', f);
  s.commit('setIsAllowExpansion', false);
  // first page replaces the list; later pages append (offset = current list length)
  await s.dispatch('fetchRoomList', {loadingMore: offset > 0});
  for (let i = 0; i < 20 && s.state.isLoading; i++) await new Promise(r => setTimeout(r, 300));
  return {total: s.state.totalRooms, hasMore: s.state.hasMore, offset: s.state.params.offset,
          rooms: s.state.kosList.map(r => ({id: r._id, url: r.share_url, title: r['room-title'], gender: r.gender,
                 area: r.area_label, available: r.available_room}))};
}"""


def list_rooms(page, lat, lng, radius_m, price_min, price_max, log, on_page=None, check=lambda: None, cache_key=None):
    resp = page.goto("https://mamikos.com/cari", wait_until="domcontentloaded")
    if resp and resp.status == 429:
        raise Blocked("Mamikos membatasi permintaan. Coba lagi nanti.")
    check_block(page.content(), page.url)
    page.wait_for_selector(".kost-rc__content", timeout=30000)
    if not page.evaluate(_STORE_JS):
        raise RuntimeError("Struktur halaman Mamikos berubah (store tidak ditemukan)")
    bb = bbox(lat, lng, radius_m)
    seen, rooms = set(), []
    for p in range(MAX_PAGES):
        check()
        res = page.evaluate(_FETCH_JS, [bb, [0, 1, 2], [price_min, price_max], p])
        new = [r for r in res["rooms"] if r["id"] not in seen]
        for r in new:
            seen.add(r["id"])
            rooms.append(r)
        if on_page:
            on_page(new, res["total"])
        log(f"Mamikos: daftar halaman {p + 1}, {len(rooms)} dari {res['total']} kos")
        if not new or not res["hasMore"] or len(rooms) >= res["total"]:
            break
        polite_sleep(1.0, 2.0)
    if cache_key and rooms and (not res["hasMore"] or len(rooms) >= res["total"]):
        db.cache_search(cache_key, rooms)
    return rooms


def _parse_detail(html):
    i = html.find("var detail = ")
    if i < 0:
        return None, None
    d, _ = json.JSONDecoder().raw_decode(html[i + len("var detail = "):])
    # The JSON-LD "telephone" on room pages is Mamikos' own support number, not the owner's,
    # and owner numbers are only shown through Mamikos chat. So no phone from Mamikos.
    return d, None


def _price(d):
    try:
        txt = d["price_title_formats"]["price_monthly"]["price"]
        return int(txt.replace(".", ""))
    except Exception:
        return d.get("price_monthly") or None


def to_record(d, phone, url):
    labels = []
    for k in ("fac_room", "fac_bath", "fac_share", "fac_price", "fac_park"):
        labels += [x for x in (d.get(k) or []) if x]
    for k in ("fac_room_other", "fac_bath_other", "fac_share_other"):
        if d.get(k):
            labels.append(d[k])
    facs = set(normalize_labels(labels))
    desc = d.get("description") or ""
    # Mamikos descriptions state whether electricity is token (not included) or included
    if re.search(r"(sudah )?termasuk (biaya )?listrik|listrik (sudah )?termasuk", desc, re.I):
        facs.add("listrik")
    if "k. mandi luar" in " ".join(labels).lower():
        facs.discard("km_dalam")
    photos = []
    for c in d.get("cards") or []:
        pu = c.get("photo_url") or {}
        u = pu.get("large") or pu.get("medium")
        if u:
            photos.append(u)
    return {
        "id": f"mamikos:{d['_id']}",
        "source": "mamikos",
        "name": d.get("room_title"),
        "gender": GENDER.get(d.get("gender"), "unknown"),
        "price": _price(d),
        "price_note": "per bulan" + (f", sisa {d['available_room']} kamar" if d.get("available_room") else ""),
        "lat": d.get("latitude"), "lng": d.get("longitude"),
        "address": ", ".join(x for x in [d.get("area_subdistrict"), d.get("area_city")] if x),
        "area": d.get("area_subdistrict"),
        "phone": phone,
        "rating": d.get("rating") or None, "reviews": d.get("review_count") or 0,
        "facilities": sorted(facs), "facilities_raw": labels,
        "photos": photos[:10], "url": url,
        "available_room": d.get("available_room"), "room_size": d.get("size"),
        "description": desc[:1500],
    }


def scan(page, lat, lng, radius_m, price_min, price_max, log, emit=None, *, check=lambda: None,
         force=False, cache_key=None, cached_rooms=None):
    cache = {} if force else db.fresh_locations("mamikos", CACHE_TTL_S)
    keep, pending = [], []
    halted = threading.Event()
    errors = []
    total = done = hits = 0

    def checkpoint():
        check()
        if halted.is_set():
            if isinstance(errors[0], Blocked):
                raise Blocked(str(errors[0]))
            raise RuntimeError(str(errors[0]))

    def fetch(room):
        try:
            checkpoint()
            polite_sleep(0.8, 1.6)
            checkpoint()
            resp = client.get(room["url"])
            if resp.status_code in (404, 410):
                return None
            d, phone = _parse_detail(checked_html(resp))
            return to_record(d, phone, room["url"]) if d else None
        except Exception as exc:
            errors.append(exc)
            halted.set()
            raise

    def publish(locations):
        ids = [key for key, (la, ln) in locations.items() if la is not None and ln is not None
               and haversine_m(lat, lng, la, ln) <= radius_m]
        keep.extend(ids)
        if emit:
            emit(ids)
            log(f"Mamikos: detail {done}/{total}", stage="detail", current=done, total=total, cached=hits)

    def save(records):
        if records:
            db.upsert_many(records)
            publish({r["id"]: (r["lat"], r["lng"]) for r in records})
            records.clear()

    def drain(wait=False):
        nonlocal done
        records = []
        try:
            for future in list(pending):
                if not wait and not future.done():
                    continue
                pending.remove(future)
                record = future.result()
                done += 1
                if record:
                    records.append(record)
                if len(records) >= 8:
                    save(records)
        finally:
            save(records)

    def enqueue(rooms, count):
        nonlocal total, done, hits
        total = count
        cached = {}
        for r in rooms:
            key = f"mamikos:{r['id']}"
            if key in cache:
                cached[key] = cache[key]
            else:
                pending.append(pool.submit(fetch, r))
        hits += len(cached)
        done += len(cached)
        publish(cached)
        drain()

    if cached_rooms and all(f"mamikos:{room['id']}" in cache for room in cached_rooms):
        total = hits = done = len(cached_rooms)
        publish({key: cache[key] for key in (f"mamikos:{room['id']}" for room in cached_rooms)})
        return keep

    with http_client() as client, ThreadPoolExecutor(2) as pool:
        try:
            if cached_rooms is not None:
                rooms = cached_rooms
                enqueue(rooms, len(rooms))
            else:
                rooms = list_rooms(page, lat, lng, radius_m, price_min, price_max, log, enqueue, checkpoint, cache_key)
            total = len(rooms)
            drain(True)
        finally:
            for future in pending:
                future.cancel()
    return keep
