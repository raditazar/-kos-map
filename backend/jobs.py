"""Background scan jobs. One thread per scan; sources run one after another.

Sources always run Mamikos, Rukita, then Google Maps (the slowest), and results are written to the
scan as they arrive so the map can show them before the whole scan ends.
"""
import threading
import time
import traceback

from playwright.sync_api import sync_playwright

from . import db
from .geo import haversine_m
from .scrapers import gmaps, mamikos, rukita
from .scrapers.base import Blocked, UA

ALL_SOURCES = ("mamikos", "rukita", "gmaps")
_running = threading.Lock()


def start(scan_id, lat, lng, radius_m, price_min, price_max, sources):
    t = threading.Thread(target=_run, args=(scan_id, lat, lng, radius_m, price_min, price_max, sources), daemon=True)
    t.start()


MAMIKOS_CHUNKS = (9, 30)  # small first chunk so results show early, then bigger ones (less waiting per chunk)


def _mamikos(lat, lng, radius_m, price_min, price_max, log, emit):
    # Mamikos list step needs a real (sync) browser page; Google Maps runs its own browser.
    with sync_playwright() as pw:
        browser = pw.chromium.launch(headless=True)
        try:
            ctx = browser.new_context(locale="id-ID", user_agent=UA, viewport={"width": 1280, "height": 900})
            rooms = mamikos.list_rooms(ctx.new_page(), lat, lng, radius_m, price_min, price_max, log)
        finally:
            browser.close()
    # Same as mamikos.scan, but in chunks so the first rooms show up before all details are read.
    keep, i = [], 0
    while i < len(rooms):
        n = MAMIKOS_CHUNKS[0] if i == 0 else MAMIKOS_CHUNKS[1]
        ids = mamikos.fetch_details(rooms[i:i + n], lambda msg: None)
        i += n
        new = []
        for kos_id in ids:  # bbox is a square; keep only what is inside the circle
            k = db.get_kos(kos_id)
            if k and k["lat"] and haversine_m(lat, lng, k["lat"], k["lng"]) <= radius_m * 1.05:
                new.append(kos_id)
        keep += new
        emit(new)
        log(f"Mamikos: detail {min(i, len(rooms))}/{len(rooms)}, {len(keep)} dalam radius")
    return keep


def _run(scan_id, lat, lng, radius_m, price_min, price_max, sources):
    sources = [s for s in ALL_SOURCES if s in sources]
    progress = {"sources": {s: {"status": "menunggu", "count": 0} for s in sources}, "log": []}
    lock = threading.Lock()

    def log(msg):
        with lock:
            progress["log"] = (progress["log"] + [time.strftime("%H:%M:%S ") + msg])[-40:]
            db.update_scan(scan_id, progress=progress)

    with _running:  # one scan at a time keeps load on the sites low
        db.update_scan(scan_id, status="running")
        try:
            for src in sources:
                seen = set()

                def emit(ids, src=src, seen=seen):
                    ids = [i for i in ids if i not in seen]
                    if not ids:
                        return
                    seen.update(ids)
                    db.add_scan_results(scan_id, ids)
                    with lock:
                        progress["sources"][src]["count"] = len(seen)
                        db.update_scan(scan_id, progress=progress)

                progress["sources"][src]["status"] = "berjalan"
                log(f"Mulai {src}")
                try:
                    if src == "mamikos":
                        emit(_mamikos(lat, lng, radius_m, price_min, price_max, log, emit))
                    elif src == "rukita":
                        emit(rukita.scan(lat, lng, radius_m, log))
                    else:
                        emit(gmaps.scan(lat, lng, radius_m, log, emit))
                    progress["sources"][src].update(status="selesai", count=len(seen))
                    log(f"{src}: selesai, {len(seen)} kos")
                except Blocked as e:
                    progress["sources"][src].update(status="diblokir", error=str(e))
                    log(f"{src}: berhenti, {e}")
                except Exception as e:
                    progress["sources"][src].update(status="gagal", error=f"{type(e).__name__}: {e}")
                    log(f"{src}: gagal, {type(e).__name__}: {e}")
                    traceback.print_exc()
            db.update_scan(scan_id, status="done", finished_at=time.time(), progress=progress)
        except Exception as e:
            traceback.print_exc()
            db.update_scan(scan_id, status="error", error=str(e), finished_at=time.time(), progress=progress)
