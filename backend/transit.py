"""Rough door-to-door travel estimates from a kos to each office, using MRT/LRT or ojek."""
import json
from pathlib import Path

from .geo import haversine_m

DATA = Path(__file__).resolve().parent.parent / "data"
TRANSIT = json.loads((DATA / "transit.json").read_text(encoding="utf-8"))
OFFICES = json.loads((DATA / "offices.json").read_text(encoding="utf-8"))

DETOUR = 1.3            # straight line -> street distance
WALK_M_PER_MIN = 80
OJEK_KMH = 20           # short hops to/from a station
OJEK_DIRECT_KMH = 15    # long rides across the city in traffic
OJEK_WAIT = 4
TRAIN_WAIT = 4
MAX_WALK_M = 1000       # beyond this, take ojek to/from the station
MAX_ACCESS_M = 3000     # ignore stations further than this

_STATIONS = [(line["id"], line["name"], s) for line in TRANSIT["lines"] for s in line["stations"]]
_TRANSFER_NAME = TRANSIT["transfer"]["station"]
_TRANSFER_MIN = TRANSIT["transfer"]["minutes"]
_HUB = {line["id"]: next(s["min"] for s in line["stations"] if s["name"] == _TRANSFER_NAME) for line in TRANSIT["lines"]}


def _access(dist_m):
    street = dist_m * DETOUR
    if dist_m <= MAX_WALK_M:
        return street / WALK_M_PER_MIN, "jalan"
    return street / 1000 / OJEK_KMH * 60 + OJEK_WAIT, "ojek"


def _ride(a, b):
    (la, _, sa), (lb, _, sb) = a, b
    if la == lb:
        return abs(sa["min"] - sb["min"])
    return abs(sa["min"] - _HUB[la]) + _TRANSFER_MIN + abs(_HUB[lb] - sb["min"])


def estimate(lat, lng, office):
    direct_m = haversine_m(lat, lng, office["lat"], office["lng"])
    street_km = direct_m * DETOUR / 1000
    if direct_m <= MAX_WALK_M:
        direct = {"minutes": round(street_km * 1000 / WALK_M_PER_MIN), "route": f"jalan kaki ~{street_km:.1f} km"}
    else:
        direct = {"minutes": round(street_km / OJEK_DIRECT_KMH * 60 + OJEK_WAIT), "route": f"ojek langsung ~{street_km:.1f} km"}
    transit_best = None
    near_o = [(st, haversine_m(lat, lng, st[2]["lat"], st[2]["lng"])) for st in _STATIONS]
    near_d = [(st, haversine_m(office["lat"], office["lng"], st[2]["lat"], st[2]["lng"])) for st in _STATIONS]
    for so, do in near_o:
        if do > MAX_ACCESS_M:
            continue
        for sd, dd in near_d:
            if dd > MAX_ACCESS_M or so is sd:
                continue
            t1, m1 = _access(do)
            t3, m3 = _access(dd)
            t2 = _ride(so, sd)
            total = t1 + TRAIN_WAIT + t2 + t3
            if t2 > 0 and (transit_best is None or total < transit_best["minutes"]):
                line_txt = "MRT" if so[0] == sd[0] == "mrt" else "LRT" if so[0] == sd[0] == "lrt" else "LRT+MRT"
                transit_best = {
                    "minutes": round(total),
                    "route": f"{m1} {round(t1)} mnt ke {so[2]['name']}, {line_txt} {t2} mnt ke {sd[2]['name']}, {m3} {round(t3)} mnt",
                }
    best = direct if transit_best is None or direct["minutes"] <= transit_best["minutes"] else transit_best
    return {**best, "direct": direct, "transit": transit_best, "direct_km": round(direct_m / 1000, 2)}


def nearest_station(lat, lng):
    st, d = min(((s, haversine_m(lat, lng, s[2]["lat"], s[2]["lng"])) for s in _STATIONS), key=lambda x: x[1])
    return {"name": f"{'MRT' if st[0] == 'mrt' else 'LRT'} {st[2]['name']}", "meters": round(d)}


def balanced_station(axa_share=0.6):
    """Station minimizing axa_share*time(AXA) + (1-axa_share)*time(CEO)."""
    offices = {o["id"]: o for o in OFFICES}
    best = None
    for line_id, _, s in _STATIONS:
        a = estimate(s["lat"], s["lng"], offices["axa"])["minutes"]
        c = estimate(s["lat"], s["lng"], offices["ceo"])["minutes"]
        b = axa_share * a + (1 - axa_share) * c
        if best is None or b < best["blended"]:
            best = {"name": f"{'MRT' if line_id == 'mrt' else 'LRT'} {s['name']}", "lat": s["lat"], "lng": s["lng"],
                    "axa": a, "ceo": c, "blended": round(b, 1)}
    return best


def travel_info(lat, lng):
    return {
        "offices": {o["id"]: estimate(lat, lng, o) for o in OFFICES},
        "nearest_station": nearest_station(lat, lng),
    }


def geojson():
    feats = []
    for line in TRANSIT["lines"]:
        feats.append({
            "type": "Feature",
            "properties": {"kind": "line", "name": line["name"], "color": line["color"]},
            "geometry": {"type": "LineString", "coordinates": [[s["lng"], s["lat"]] for s in line["stations"]]},
        })
        for s in line["stations"]:
            feats.append({
                "type": "Feature",
                "properties": {"kind": "station", "name": f"{line['name'].split()[0]} {s['name']}", "color": line["color"]},
                "geometry": {"type": "Point", "coordinates": [s["lng"], s["lat"]]},
            })
    return {"type": "FeatureCollection", "features": feats}
