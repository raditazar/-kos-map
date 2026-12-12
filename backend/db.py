import json
import sqlite3
import threading
import time
from contextlib import closing, contextmanager
from pathlib import Path

from .geo import haversine_m

DB_PATH = Path(__file__).resolve().parent.parent / "data" / "kos.db"
_lock = threading.Lock()

SCHEMA = """
CREATE TABLE IF NOT EXISTS search_cache (
  key TEXT PRIMARY KEY, results TEXT NOT NULL, fetched_at REAL NOT NULL
);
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


@contextmanager
def transaction():
    with closing(connect()) as con, con:
        yield con


def init():
    with _lock, transaction() as con:
        con.executescript(SCHEMA)


def _values(rec):
    rec = dict(rec)
    rec.setdefault("fetched_at", time.time())
    for c in JSON_COLS:
        rec[c] = json.dumps(rec.get(c) or [], ensure_ascii=False)
    return [rec.get(c) for c in KOS_COLS]


def upsert_kos(rec):
    upsert_many([rec])


def upsert_many(records):
    with _lock, transaction() as con:
        con.executemany(
            f"INSERT OR REPLACE INTO kos ({','.join(KOS_COLS)}) VALUES ({','.join('?' * len(KOS_COLS))})", map(_values, records))


def cached_search(key, ttl=86400):
    with transaction() as con:
        row = con.execute("SELECT results FROM search_cache WHERE key=? AND fetched_at>?",
                          (key, time.time() - ttl)).fetchone()
    return json.loads(row[0]) if row else None


def cache_search(key, results):
    with _lock, transaction() as con:
        con.execute("INSERT OR REPLACE INTO search_cache VALUES (?,?,?)",
                    (key, json.dumps(results), time.time()))


def fresh_locations(source, ttl):
    with transaction() as con:
        return {r[0]: (r[1], r[2]) for r in con.execute(
            "SELECT id,lat,lng FROM kos WHERE source=? AND fetched_at>?", (source, time.time() - ttl))}


def records_for(ids):
    with transaction() as con:
        return [_row(r) for r in con.execute("SELECT * FROM kos WHERE id IN (SELECT value FROM json_each(?))",
                                              (json.dumps(list(ids)),))]


def interrupt_scans():
    with _lock, transaction() as con:
        con.execute("UPDATE scan SET status='error',error='Server dimulai ulang',finished_at=? "
                    "WHERE status IN ('running','queued')", (time.time(),))


def get_kos(kos_id):
    with transaction() as con:
        r = con.execute("SELECT * FROM kos WHERE id=?", (kos_id,)).fetchone()
    return _row(r) if r else None


def fresh(kos_id, max_age_s):
    with transaction() as con:
        r = con.execute("SELECT fetched_at FROM kos WHERE id=?", (kos_id,)).fetchone()
    return bool(r and r["fetched_at"] and time.time() - r["fetched_at"] < max_age_s)


def _row(r):
    d = dict(r)
    for c in JSON_COLS:
        if c in d:
            d[c] = json.loads(d[c] or "[]")
    return d


def all_kos():
    with transaction() as con:
        return [_row(r) for r in con.execute("SELECT * FROM kos")]


def create_scan(lat, lng, radius_m, price_min, price_max):
    with _lock, transaction() as con:
        cur = con.execute(
            "INSERT INTO scan (lat,lng,radius_m,price_min,price_max,status,progress,created_at) VALUES (?,?,?,?,?,?,?,?)",
            (lat, lng, radius_m, price_min, price_max, "queued", "{}", time.time()))
        return cur.lastrowid


def update_scan(scan_id, **kw):
    if "progress" in kw:
        kw["progress"] = json.dumps(kw["progress"], ensure_ascii=False)
    sets = ",".join(f"{k}=?" for k in kw)
    with _lock, transaction() as con:
        con.execute(f"UPDATE scan SET {sets} WHERE id=?", (*kw.values(), scan_id))


def get_scan(scan_id):
    with transaction() as con:
        r = con.execute("SELECT * FROM scan WHERE id=?", (scan_id,)).fetchone()
    if not r:
        return None
    d = dict(r)
    d["progress"] = json.loads(d["progress"] or "{}")
    return d


def list_scans():
    with transaction() as con:
        rows = con.execute("""SELECT id,lat,lng,radius_m,status,created_at,finished_at,progress,
            (SELECT count(*) FROM scan_result WHERE scan_id=scan.id) AS count
            FROM scan ORDER BY id DESC LIMIT 50""")
        scans = [dict(r) for r in rows]
    for scan in scans:
        scan["sources"] = json.loads(scan.pop("progress") or "{}").get("sources", {})
        end = scan["finished_at"]
        scan["duration"] = round(end - scan["created_at"]) if end else None
    return scans


def add_scan_results(scan_id, kos_ids):
    with _lock, transaction() as con:
        con.executemany("INSERT OR IGNORE INTO scan_result VALUES (?,?)", [(scan_id, k) for k in kos_ids])


def scan_kos_ids(scan_ids, *, within_radius=False):
    if not scan_ids:
        return set()
    with transaction() as con:
        params = ",".join("?" * len(scan_ids))
        if within_radius:
            # Older scans allowed 5% extra distance and shared listing coordinates can change.
            rows = con.execute(f"""SELECT kos_id, s.lat, s.lng, k.lat, k.lng, s.radius_m
                FROM scan_result r JOIN scan s ON s.id=r.scan_id JOIN kos k ON k.id=r.kos_id
                WHERE r.scan_id IN ({params}) AND k.lat IS NOT NULL AND k.lng IS NOT NULL""", list(scan_ids))
            return {key for key, lat, lng, x, y, radius in rows if haversine_m(lat, lng, x, y) <= radius}
        q = f"SELECT DISTINCT kos_id FROM scan_result WHERE scan_id IN ({params})"
        return {r[0] for r in con.execute(q, list(scan_ids))}


def shortlist_all():
    with transaction() as con:
        return {r["kos_id"]: dict(r) for r in con.execute("SELECT * FROM shortlist")}


def shortlist_set(kos_id, status, note):
    with _lock, transaction() as con:
        if status is None and not note:
            con.execute("DELETE FROM shortlist WHERE kos_id=?", (kos_id,))
        else:
            con.execute("INSERT OR REPLACE INTO shortlist VALUES (?,?,?,?)", (kos_id, status, note, time.time()))


def rukita_index_get():
    with transaction() as con:
        return {r["slug"]: dict(r) for r in con.execute("SELECT * FROM rukita_index")}


def rukita_index_put(slug, lat, lng):
    with _lock, transaction() as con:
        con.execute("INSERT OR REPLACE INTO rukita_index VALUES (?,?,?,?)", (slug, lat, lng, time.time()))
