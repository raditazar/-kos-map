"""One scan at a time, with independent per-source workers."""
import threading
import time
import traceback
from concurrent.futures import ThreadPoolExecutor

from playwright.sync_api import sync_playwright

from . import db
from .scrapers import gmaps, mamikos, rukita
from .scrapers.base import Blocked, UA

ALL_SOURCES = ("mamikos", "rukita", "gmaps")
_running = threading.Lock()
_events = {}


class Cancelled(Exception):
    pass


def start(scan_id, *args):
    event = _events[scan_id] = threading.Event()
    threading.Thread(target=_run, args=(scan_id, *args), kwargs={"event": event}, daemon=True).start()


def cancel(scan_id):
    event = _events.get(scan_id)
    if event:
        event.set()
    return bool(event)


def _mamikos(lat, lng, radius_m, price_min, price_max, log, emit, **options):
    key = f"mamikos:{lat},{lng},{radius_m},{price_min},{price_max}"
    if not options["force"]:
        rooms = db.cached_search(key)
        if rooms is not None:
            return mamikos.scan(None, lat, lng, radius_m, price_min, price_max, log, emit,
                                cached_rooms=rooms, **options)
    with sync_playwright() as pw:
        browser = pw.chromium.launch(headless=True)
        try:
            page = browser.new_page(locale="id-ID", user_agent=UA, viewport={"width": 1280, "height": 900})
            return mamikos.scan(page, lat, lng, radius_m, price_min, price_max, log, emit, cache_key=key, **options)
        finally:
            browser.close()


def _run(scan_id, lat, lng, radius_m, price_min, price_max, sources, force=False, event=None):
    event = event or threading.Event()
    progress = {"sources": {s: {"status": "menunggu", "count": 0} for s in ALL_SOURCES if s in sources},
                "log": [], "version": 0, "force_refresh": force}
    lock = threading.Lock()

    def check():
        if event.is_set():
            raise Cancelled()

    def run_source(src):
        info = progress["sources"][src]
        seen = set()
        started = time.monotonic()

        def log(msg, **fields):
            with lock:
                info.update(fields)
                progress["log"] = (progress["log"] + [time.strftime("%H:%M:%S ") + msg])[-40:]
                db.update_scan(scan_id, progress=progress)

        def emit(ids):
            with lock:
                new = set(ids) - seen
                if new:
                    db.add_scan_results(scan_id, new)
                    seen.update(new)
                    info["count"] = len(seen)
                    progress["version"] += 1
                    db.update_scan(scan_id, progress=progress)

        status, error = "selesai", None
        try:
            check()
            log(f"Mulai {src}", status="berjalan")
            args = (lat, lng, radius_m)
            if src == "mamikos":
                args += (price_min, price_max)
            fn = {"mamikos": _mamikos, "gmaps": gmaps.scan, "rukita": rukita.scan}[src]
            emit(fn(*args, log, emit, check=check, force=force))
            check()
        except Cancelled:
            status = "dibatalkan"
        except Blocked as exc:
            status, error = "diblokir", str(exc)
        except Exception as exc:
            status, error = "gagal", str(exc)
            traceback.print_exc()
        log(f"{src}: {status}, {len(seen)} kos", status=status, error=error,
            duration=round(time.monotonic() - started, 2))

    with _running:
        try:
            db.update_scan(scan_id, status="running", progress=progress)
            with ThreadPoolExecutor(max_workers=3) as pool:
                list(pool.map(run_source, progress["sources"]))
            db.update_scan(scan_id, status="cancelled" if event.is_set() else "done",
                           finished_at=time.time(), progress=progress)
        except Exception as exc:
            traceback.print_exc()
            db.update_scan(scan_id, status="error", error=str(exc), finished_at=time.time(), progress=progress)
        finally:
            _events.pop(scan_id, None)
