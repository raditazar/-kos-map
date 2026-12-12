"""Offline regression tests. Run with python -m unittest spikes.test_scan."""
import tempfile
import threading
import time
import unittest
from pathlib import Path
from unittest.mock import patch

from backend import db, jobs
from backend.scrapers import gmaps
from backend.scrapers.base import Blocked, checked_html

ARGS = (-6.2, 106.8, 200, 1000000, 3500000)


class ScanTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.enterContext(patch.object(db, "DB_PATH", Path(tmp.name) / "scan.db"))
        db.init()
        self.sid = db.create_scan(*ARGS)

    def test_radius_is_specific_to_each_scan(self):
        lat, lng = ARGS[:2]
        other = db.create_scan(lat + .002, lng, *ARGS[2:])
        rooms = [{"id": "inside"}, {"id": "outside"}]
        keys = ["mamikos:inside", "mamikos:outside"]
        for key, offset in zip(keys, (.001, .00185)):  # 111 m and 206 m from the pin
            db.upsert_kos({"id": key, "lat": lat + offset, "lng": lng, "source": "mamikos"})
        db.cache_search(f"mamikos:{lat},{lng},200,1000000,3500000", rooms)
        jobs._run(self.sid, *ARGS, ["mamikos"])
        self.assertEqual(db.scan_kos_ids([self.sid]), {keys[0]})
        db.add_scan_results(self.sid, keys)
        self.assertEqual(db.scan_kos_ids([self.sid], within_radius=True), {keys[0]})
        db.add_scan_results(other, [keys[1]])
        self.assertEqual(db.scan_kos_ids([self.sid, other], within_radius=True), set(keys))

    def test_rate_limit(self):
        import httpx
        with self.assertRaises(Blocked):
            checked_html(httpx.Response(429))

    def test_parallel_partial(self):
        barrier = threading.Barrier(3, timeout=5)

        def scraper(*args, **kwargs):
            barrier.wait()
            args[-1](["a", "a"])
            return ["a"]

        def blocked(*args, **kwargs):
            barrier.wait()
            raise Blocked("Verifikasi")

        with patch.object(jobs, "_mamikos", scraper), patch.object(jobs.gmaps, "scan", blocked), \
                patch.object(jobs.rukita, "scan", scraper):
            jobs._run(self.sid, *ARGS, jobs.ALL_SOURCES)
        p = db.get_scan(self.sid)["progress"]
        self.assertEqual(p["sources"]["gmaps"]["status"], "diblokir")
        self.assertEqual(p["sources"]["mamikos"]["count"], 1)
        self.assertEqual(p["version"], 2)
        self.assertEqual(db.scan_kos_ids([self.sid]), {"a"})

    def test_cancel_keeps_partial_results(self):
        started = threading.Event()
        resume = threading.Event()

        def scan(*args, check, force):
            args[-1](["a"])
            started.set()
            resume.wait(3)
            check()
            return ["b"]

        with patch.object(jobs.rukita, "scan", scan):
            jobs.start(self.sid, *ARGS, ["rukita"])
            self.assertTrue(started.wait(3))
            self.assertTrue(jobs.cancel(self.sid))
            resume.set()
            for _ in range(100):
                if db.get_scan(self.sid)["status"] == "cancelled":
                    break
                time.sleep(.02)
        self.assertEqual(db.get_scan(self.sid)["status"], "cancelled")
        self.assertEqual(db.scan_kos_ids([self.sid]), {"a"})

    def test_full_cache_nearest_and_expiry(self):
        lat, lng = ARGS[:2]
        items = [{"href": f"https://www.google.com/maps/place/Kos{i}/!3d{lat + i/100000}!4d{lng}",
                  "name": f"Kos {i}", "text": ""} for i in range(125)]
        key = f"kost@{lat},{lng},17z"
        db.cache_search(key, items[::-1])
        self.assertIsNone(db.cached_search(key, ttl=-1))
        db.cache_search(f"mamikos:{lat},{lng},200,1000000,3500000", [{"id": "room"}])
        db.upsert_kos({"id": "mamikos:room", "lat": lat, "lng": lng, "source": "mamikos"})
        db.shortlist_set("mamikos:room", "baru", "catatan")
        db.init()
        with patch("playwright.async_api.async_playwright", side_effect=AssertionError), \
                patch.object(jobs, "sync_playwright", side_effect=AssertionError):
            jobs._run(self.sid, *ARGS, ["gmaps", "mamikos"])
        ids = db.scan_kos_ids([self.sid])
        self.assertEqual(len(ids), gmaps.MAX_DETAILS + 1)
        self.assertIn("gmaps:Kos0", ids)
        self.assertNotIn("gmaps:Kos124", ids)
        self.assertEqual(db.shortlist_all()["mamikos:room"]["note"], "catatan")
        self.assertEqual(len(db.records_for(ids)), len(ids))

    def test_retry_and_validation(self):
        from fastapi.testclient import TestClient
        from backend.app import app
        db.update_scan(self.sid, status="done", progress={"sources": {"gmaps": {"status": "gagal"}}})
        url = f"/api/scan/{self.sid}/retry"
        with TestClient(app) as client, patch.object(jobs, "start") as start:
            self.assertEqual(client.post(url+"?source=rukita").status_code, 409)
            self.assertEqual(client.post(url+"?source=gmaps").status_code, 200)
            start.assert_called_once()
            self.assertEqual(start.call_args.args[1:], (*ARGS, ["gmaps"], False))
            self.assertEqual(client.post("/api/scan", json={"lat":0,"lng":0,"price_max":1}).status_code, 400)
            self.assertEqual(client.post("/api/scan", json={"lat":90,"lng":0}).status_code, 422)
