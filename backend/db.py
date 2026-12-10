import json
import sqlite3
import threading
import time
from pathlib import Path

DB_PATH = Path(__file__).resolve().parent.parent / "data" / "kos.db"
_lock = threading.Lock()

SCHEMA = """
CREATE TABLE IF NOT EXISTS kos (
  id TEXT PRIMARY KEY,          -- '<source>:<external id>'
  source TEXT NOT NULL,         -- mamikos | gmaps | rukita
  name TEXT, gender TEXT,       -- putra | campur | putri | unknown
  price INTEGER, price_note TEXT,
  lat REAL, lng REAL, address TEXT, area TEXT,
  phone TEXT, rating REAL, reviews INTEGER,
  facilities TEXT,              -- JSON list of normalized keys
  facilities_raw TEXT,          -- JSON list of original labels
  photos TEXT,                  -- JSON list of URLs
  url TEXT, available_room INTEGER, room_size TEXT, description TEXT,
  fetched_at REAL
);
CREATE TABLE IF NOT EXISTS scan (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  lat REAL, lng REAL, radius_m INTEGER, price_min INTEGER, price_max INTEGER,
  status TEXT, progress TEXT, error TEXT, created_at REAL, finished_at REAL
);
CREATE TABLE IF NOT EXISTS scan_result (scan_id INTEGER, kos_id TEXT, PRIMARY KEY (scan_id, kos_id));
CREATE TABLE IF NOT EXISTS shortlist (
  kos_id TEXT PRIMARY KEY, status TEXT, note TEXT, updated_at REAL
);
CREATE TABLE IF NOT EXISTS rukita_index (
  slug TEXT PRIMARY KEY, lat REAL, lng REAL, fetched_at REAL
);
"""

JSON_COLS = ("facilities", "facilities_raw", "photos")
KOS_COLS = ("id", "source", "name", "gender", "price", "price_note", "lat", "lng", "address", "area", "phone",
            "rating", "reviews", "facilities", "facilities_raw", "photos", "url", "available_room", "room_size",
            "description", "fetched_at")


def connect():
    DB_PATH.parent.mkdir(parents=True, exist_ok=True)
    con = sqlite3.connect(DB_PATH, check_same_thread=False, timeout=30)
    con.row_factory = sqlite3.Row
    return con


def init():
    with _lock, connect() as con:
        con.executescript(SCHEMA)


def upsert_kos(rec: dict):
    rec = dict(rec)
    rec.setdefault("fetched_at", time.time())
    for c in JSON_COLS:
        rec[c] = json.dumps(rec.get(c) or [], ensure_ascii=False)
    vals = [rec.get(c) for c in KOS_COLS]
    with _lock, connect() as con:
        con.execute(
            f"INSERT OR REPLACE INTO kos ({','.join(KOS_COLS)}) VALUES ({','.join('?' * len(KOS_COLS))})", vals)


def get_kos(kos_id):
    with connect() as con:
        r = con.execute("SELECT * FROM kos WHERE id=?", (kos_id,)).fetchone()
    return _row(r) if r else None


def fresh(kos_id, max_age_s):
    with connect() as con:
        r = con.execute("SELECT fetched_at FROM kos WHERE id=?", (kos_id,)).fetchone()
    return bool(r and r["fetched_at"] and time.time() - r["fetched_at"] < max_age_s)


def _row(r):
    d = dict(r)
    for c in JSON_COLS:
        if c in d:
            d[c] = json.loads(d[c] or "[]")
    return d


def all_kos():
    with connect() as con:
        return [_row(r) for r in con.execute("SELECT * FROM kos")]


def create_scan(lat, lng, radius_m, price_min, price_max):
    with _lock, connect() as con:
        cur = con.execute(
            "INSERT INTO scan (lat,lng,radius_m,price_min,price_max,status,progress,created_at) VALUES (?,?,?,?,?,?,?,?)",
            (lat, lng, radius_m, price_min, price_max, "queued", "{}", time.time()))
        return cur.lastrowid


def update_scan(scan_id, **kw):
    if "progress" in kw:
        kw["progress"] = json.dumps(kw["progress"], ensure_ascii=False)
    sets = ",".join(f"{k}=?" for k in kw)
    with _lock, connect() as con:
        con.execute(f"UPDATE scan SET {sets} WHERE id=?", (*kw.values(), scan_id))


def get_scan(scan_id):
    with connect() as con:
        r = con.execute("SELECT * FROM scan WHERE id=?", (scan_id,)).fetchone()
    if not r:
        return None
    d = dict(r)
    d["progress"] = json.loads(d["progress"] or "{}")
    return d


def list_scans():
    with connect() as con:
        return [dict(r) for r in con.execute("SELECT id,lat,lng,radius_m,status,created_at FROM scan ORDER BY id DESC LIMIT 50")]


def add_scan_results(scan_id, kos_ids):
    with _lock, connect() as con:
        con.executemany("INSERT OR IGNORE INTO scan_result VALUES (?,?)", [(scan_id, k) for k in kos_ids])


def scan_kos_ids(scan_ids):
    if not scan_ids:
        return set()
    with connect() as con:
        q = f"SELECT DISTINCT kos_id FROM scan_result WHERE scan_id IN ({','.join('?' * len(scan_ids))})"
        return {r[0] for r in con.execute(q, list(scan_ids))}


def shortlist_all():
    with connect() as con:
        return {r["kos_id"]: dict(r) for r in con.execute("SELECT * FROM shortlist")}


def shortlist_set(kos_id, status, note):
    with _lock, connect() as con:
        if status is None and not note:
            con.execute("DELETE FROM shortlist WHERE kos_id=?", (kos_id,))
        else:
            con.execute("INSERT OR REPLACE INTO shortlist VALUES (?,?,?,?)", (kos_id, status, note, time.time()))


def rukita_index_get():
    with connect() as con:
        return {r["slug"]: dict(r) for r in con.execute("SELECT * FROM rukita_index")}


def rukita_index_put(slug, lat, lng):
    with _lock, connect() as con:
        con.execute("INSERT OR REPLACE INTO rukita_index VALUES (?,?,?,?)", (slug, lat, lng, time.time()))
