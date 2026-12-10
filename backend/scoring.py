"""Two scores per kos.

completeness (0-100): how much verifiable data we have. Weights chosen with the user; things that prove the
kos is real and reachable (price, phone) weigh most.

match (0-100): how well the kos fits the user's needs. Location uses a 60:40 blend of travel time to AXA and to
CEO, so a kos next to AXA but far from CEO does not automatically win.
"""

COMPLETENESS_WEIGHTS = {"harga": 25, "telepon": 20, "foto": 15, "ulasan": 15, "gender": 10, "fasilitas": 10, "multi_sumber": 5}
MATCH_WEIGHTS = {"lokasi": 40, "harga": 25, "fasilitas_wajib": 20, "kelengkapan": 15}
DEFAULT_REQUIRED = ["km_dalam", "ac"]
AXA_SHARE = 0.6

LOC_FULL, LOC_ZERO = 18, 55          # blended minutes: best possible (~18, at MRT Bendungan Hilir) full, >=55 zero
PRICE_FULL, PRICE_LOW = 1_800_000, 3_000_000


def completeness(k):
    reviews = k.get("reviews") or 0
    if reviews >= 20:
        rev = 15
    elif reviews >= 5:
        rev = 10
    elif reviews >= 1:
        rev = 5
    elif any(s in ("mamikos", "rukita") for s in k["sources"]):
        rev = 8  # managed listing platform without reviews yet
    else:
        rev = 0
    parts = {
        "harga": 25 if k.get("price") else 0,
        "telepon": 20 if k.get("phone") else 0,
        "foto": min(15, 5 * len(k.get("photos") or [])),
        "ulasan": rev,
        "gender": 10 if k.get("gender") not in (None, "unknown") else 0,
        "fasilitas": 10 if len(k.get("facilities") or []) >= 3 else 0,
        "multi_sumber": 5 if len(k.get("sources") or []) > 1 else 0,
    }
    return {"score": sum(parts.values()), "parts": parts}


def blended_minutes(travel):
    o = travel["offices"]
    return AXA_SHARE * o["axa"]["minutes"] + (1 - AXA_SHARE) * o["ceo"]["minutes"]


def _lin(x, full_at, zero_at):
    """1.0 at/below full_at, 0.0 at/above zero_at, linear between."""
    if x <= full_at:
        return 1.0
    if x >= zero_at:
        return 0.0
    return (zero_at - x) / (zero_at - full_at)


def match(k, required=None):
    required = DEFAULT_REQUIRED if required is None else required
    bm = blended_minutes(k["travel"])
    lokasi = round(MATCH_WEIGHTS["lokasi"] * _lin(bm, LOC_FULL, LOC_ZERO), 1)
    p = k.get("price")
    if p is None:
        harga = 8.0
    else:
        harga = round(5 + 20 * _lin(p, PRICE_FULL, PRICE_LOW), 1)
    if required:
        have = sum(1 for f in required if f in (k.get("facilities") or []))
        fas = round(MATCH_WEIGHTS["fasilitas_wajib"] * have / len(required), 1)
    else:
        fas = float(MATCH_WEIGHTS["fasilitas_wajib"])
    kel = round(k["completeness"]["score"] * MATCH_WEIGHTS["kelengkapan"] / 100, 1)
    parts = {"lokasi": lokasi, "harga": harga, "fasilitas_wajib": fas, "kelengkapan": kel}
    return {"score": round(sum(parts.values())), "parts": parts, "blended_minutes": round(bm, 1)}
