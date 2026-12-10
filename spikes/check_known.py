import sys

from backend import db
from backend.geo import haversine_m

sid = int(sys.argv[1])
lat, lng = -6.2088638, 106.8214953
ids = db.scan_kos_ids([sid])
ks = [k for k in db.all_kos() if k["id"] in ids]
print("records", len(ks))
for pat in ["F7", "Executive", "Puri Indah", "Tulip", "Kost 19", "23 Residence", "Cove", "10 Residence"]:
    hit = [k for k in ks if pat.lower() in (k["name"] or "").lower()]
    print(f"{pat:14}", [(k["name"][:40], k["phone"], round(haversine_m(lat, lng, k["lat"], k["lng"]))) for k in hit])
print("broken", [k["name"] for k in ks if "terhubung" in (k["name"] or "")])
