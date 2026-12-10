"""Run one scan synchronously from the CLI: python -m spikes.run_scan <lat> <lng> <radius_m> [sources...]"""
import sys
import time

from backend import db, jobs

lat, lng, radius = float(sys.argv[1]), float(sys.argv[2]), int(sys.argv[3])
sources = sys.argv[4:] or list(jobs.ALL_SOURCES)
db.init()
sid = db.create_scan(lat, lng, radius, 1_000_000, 3_500_000)
t0 = time.time()
jobs._run(sid, lat, lng, radius, 1_000_000, 3_500_000, sources)
s = db.get_scan(sid)
print("status", s["status"], s["error"], f"{time.time() - t0:.0f}s")
for line in s["progress"]["log"]:
    print(" ", line)
print(s["progress"]["sources"])
print("SCAN_ID", sid)
