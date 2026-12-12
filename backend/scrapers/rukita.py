"""Rukita: robots.txt disallows /search, so we read the public place sitemap, keep places whose slug
mentions a South/Central Jakarta area, and read each place page (JSON-LD has coordinates and price)."""
import html as htmllib
import json
import time
import threading
import re
from concurrent.futures import ThreadPoolExecutor

from .. import db
from ..facilities import from_text
from ..geo import haversine_m
from .base import CACHE_TTL_S, checked_html, http_client, polite_sleep

SITEMAP = "https://www.rukita.co/place/sitemap.xml"
AREAS = ("setiabudi", "kuningan", "karet", "benhil", "bendungan", "tebet", "menteng", "cikini", "sudirman",
         "semanggi", "senopati", "kebayoran", "blok-m", "blokm", "gandaria", "cipete", "fatmawati", "cilandak",
         "pondok-labu", "lebak-bulus", "kemang", "mampang", "pancoran", "guntur", "manggarai", "pasar-minggu",
         "ragunan", "pela", "petogogan", "senayan", "gatot", "rasuna", "epicentrum", "kalibata", "duren",
         "pejaten", "tanah-abang", "thamrin", "simatupang", "antasari", "radio-dalam", "permata-hijau",
         "tendean", "jakarta-selatan", "jaksel", "dukuh", "casablanca", "kasablanka", "pasar-manggis",
         "menteng-atas", "cideng", "kebon-sirih", "mampang-prapatan", "warung-buncit", "buncit", "cipulir")


def _clean_text(page_html):
    t = re.sub(r"<script.*?</script>|<style.*?</style>", "", page_html, flags=re.S)
    t = htmllib.unescape(re.sub(r"<[^>]+>", "|", t))
    return re.sub(r"\|+", "|", t)


def _ld_place(page_html):
    for m in re.finditer(r'<script[^>]*application/ld\+json[^>]*>(.*?)</script>', page_html, re.S):
        try:
            data = json.loads(m.group(1))
        except Exception:
            continue
        for item in (data if isinstance(data, list) else data.get("@graph", [data])):
            if isinstance(item, dict) and item.get("geo"):
                return item
    return None


def parse_place(slug, page_html, url):
    ld = _ld_place(page_html)
    if not ld:
        return None
    lat, lng = float(ld["geo"]["latitude"]), float(ld["geo"]["longitude"])
    name = ld.get("name") or slug
    text = _clean_text(page_html)
    cut = min([i for i in (text.find("you might like"), text.find("Similar"), text.find("Kost you might")) if i > 0]
              or [len(text)])
    own = text[:cut]
    gender = "unknown"
    m = re.search(r"Coliving\|•\|(Female Only|Male Only|Male & Female|Mixed)", own)
    if m:
        gender = {"Female Only": "putri", "Male Only": "putra"}.get(m.group(1), "campur")
    price = None
    pm = re.search(r"Rp\s?([\d.]+)", ld.get("priceRange") or "")
    if pm:
        price = int(pm.group(1).replace(".", ""))
    photos = list(dict.fromkeys(re.findall(r'https://images\.rukita\.co/[^"\'\s)]+?\.(?:jpe?g|png|webp)', page_html)))
    photos = [p for p in photos if "logo" not in p and "icon" not in p][:8]
    addr = ld.get("address") or {}
    return {
        "id": f"rukita:{slug}", "source": "rukita", "name": name, "gender": gender,
        "price": price, "price_note": "harga mulai, per bulan",
        "lat": lat, "lng": lng,
        "address": addr.get("streetAddress") if isinstance(addr, dict) else str(addr),
        "area": addr.get("addressLocality") if isinstance(addr, dict) else None,
        "phone": None, "rating": None, "reviews": 0,
        "facilities": from_text(own[:15000]), "facilities_raw": ["(dari halaman Rukita)"],
        "photos": photos, "url": url, "available_room": None, "room_size": None,
        "description": (ld.get("description") or "")[:1500],
    }


def _slugs(client):
    response = client.get(SITEMAP)
    xml = checked_html(response)
    urls = re.findall(r"<loc>(https://www\.rukita\.co/en/place/[^<]+)</loc>", xml)
    return [u.rsplit("/", 1)[1] for u in urls]


def ensure_index(log, workers=4, *, check=lambda: None, force=False):
    idx = db.rukita_index_get()
    halted = threading.Event()

    def one(slug):
        check()
        if halted.is_set():
            return
        polite_sleep(0.2, 0.8)
        check()
        if halted.is_set():
            return
        url = f"https://www.rukita.co/en/place/{slug}"
        r = client.get(url)
        try:
            if r.status_code in (404, 410):
                db.rukita_index_put(slug, None, None)
                return
            checked_html(r)
        except Exception:
            halted.set()
            raise
        rec = parse_place(slug, r.text, url)
        if rec:
            db.upsert_kos(rec)
            db.rukita_index_put(slug, rec["lat"], rec["lng"])
        elif slug not in idx:
            db.rukita_index_put(slug, None, None)

    slugs = None if force else db.cached_search(SITEMAP)
    if slugs is None:
        with http_client() as client:
            slugs = _slugs(client)
            if not slugs:
                raise ValueError("Daftar Rukita tidak tersedia")
            db.cache_search(SITEMAP, slugs)
    todo = [s for s in slugs if any(a in s for a in AREAS)
            and (s not in idx or (idx[s]["lat"] is None and
                                   idx[s]["fetched_at"] < time.time() - CACHE_TTL_S))]
    if todo:
        with http_client() as client, ThreadPoolExecutor(workers) as ex:
            for i, _ in enumerate(ex.map(one, todo), 1):
                if i % 20 == 0:
                    log(f"Rukita: indeks {i}/{len(todo)}")
    return set(todo)


def scan(lat, lng, radius_m, log, emit=None, *, check=lambda: None, force=False):
    updated = ensure_index(log, check=check, force=force)
    cache = db.fresh_locations("rukita", CACHE_TTL_S)
    ids, todo = [], []
    for slug, row in db.rukita_index_get().items():
        if row["lat"] is None or haversine_m(lat, lng, row["lat"], row["lng"]) > radius_m:
            continue
        key = f"rukita:{slug}"
        if key in cache and (not force or slug in updated):
            ids.append(key)
        else:
            todo.append(slug)
    if emit:
        emit(ids)
        log(f"Rukita: {len(ids)} tersimpan", cached=len(ids))
    if not todo:
        return ids
    with http_client() as client:
        for i, slug in enumerate(todo, 1):
            check()
            url = f"https://www.rukita.co/en/place/{slug}"
            r = client.get(url)
            if r.status_code in (404, 410):
                db.rukita_index_put(slug, None, None)
                continue
            rec = parse_place(slug, checked_html(r), url)
            if rec:
                db.upsert_kos(rec)
                db.rukita_index_put(slug, rec["lat"], rec["lng"])
                if haversine_m(lat, lng, rec["lat"], rec["lng"]) <= radius_m:
                    ids.append(rec["id"])
                    if emit:
                        emit([rec["id"]])
            if emit:
                log(f"Rukita: detail {i}/{len(todo)}", stage="detail", current=i, total=len(todo))
            polite_sleep(0.3, 0.8)
    return ids
