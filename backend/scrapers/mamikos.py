"""Mamikos: list rooms inside a bbox through the site's own search page, then read each room page.

The list API response is encrypted, so the list step drives the real search page in Playwright and
reads the decrypted results from its Vuex store. Room pages embed `var detail = {...}` in HTML, so
detail fetching is plain HTTP.
"""
import json
import re
from concurrent.futures import ThreadPoolExecutor

from .. import db
from ..facilities import normalize_labels, from_text
from ..geo import bbox, haversine_m
from .base import Blocked, CACHE_TTL_S, check_block, http_client, polite_sleep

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


def list_rooms(page, lat, lng, radius_m, price_min, price_max, log):
    page.goto("https://mamikos.com/cari", wait_until="domcontentloaded")
    check_block(page.content(), page.url)
    page.wait_for_selector(".kost-rc__content", timeout=30000)
    if not page.evaluate(_STORE_JS):
        raise RuntimeError("Struktur halaman Mamikos berubah (store tidak ditemukan)")
    bb = bbox(lat, lng, radius_m)
    seen, rooms = set(), []
    for p in range(MAX_PAGES):
        res = page.evaluate(_FETCH_JS, [bb, [0, 1, 2], [price_min, price_max], p])
        new = [r for r in res["rooms"] if r["id"] not in seen]
        for r in new:
            seen.add(r["id"])
            rooms.append(r)
        log(f"Mamikos: daftar halaman {p + 1}, {len(rooms)} dari {res['total']} kos")
        if not new or not res["hasMore"] or len(rooms) >= res["total"]:
            break
        polite_sleep(1.0, 2.0)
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


def fetch_details(rooms, log, workers=3):
    client = http_client()
    done = {"n": 0}

    def one(r):
        kos_id = f"mamikos:{r['id']}"
        if db.fresh(kos_id, CACHE_TTL_S):
            return kos_id
        polite_sleep(0.3, 1.0)
        resp = client.get(r["url"])
        check_block(resp.text, str(resp.url))
        d, phone = _parse_detail(resp.text)
        if not d:
            return None
        db.upsert_kos(to_record(d, phone, r["url"]))
        return kos_id

    ids = []
    with ThreadPoolExecutor(workers) as ex:
        for kos_id in ex.map(one, rooms):
            done["n"] += 1
            if kos_id:
                ids.append(kos_id)
            if done["n"] % 10 == 0 or done["n"] == len(rooms):
                log(f"Mamikos: detail {done['n']}/{len(rooms)}")
    client.close()
    return ids


def scan(page, lat, lng, radius_m, price_min, price_max, log):
    rooms = list_rooms(page, lat, lng, radius_m, price_min, price_max, log)
    ids = fetch_details(rooms, log)
    # bbox is a square; keep only what is inside the circle
    keep = []
    for kos_id in ids:
        k = db.get_kos(kos_id)
        if k and k["lat"] and haversine_m(lat, lng, k["lat"], k["lng"]) <= radius_m * 1.05:
            keep.append(kos_id)
    return keep
