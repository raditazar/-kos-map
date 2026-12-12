"""Group records from different sources (and Mamikos room types) that describe the same kos."""
import re

from rapidfuzz import fuzz

from .geo import haversine_m

SOURCE_RANK = {"mamikos": 0, "rukita": 1, "gmaps": 2}
_STRIP = re.compile(r"\b(kost?|kos-kosan|rumah|tipe [a-z0-9]+|type [a-z0-9]+|jakarta( selatan| pusat)?|selatan|pusat|"
                    r"rukita|apik|singgahsini|eksklusif|exclusive|putra|putri|campur|residence|house|vip|premium)\b")


def _norm(name):
    n = (name or "").lower()
    n = _STRIP.sub(" ", n)
    return re.sub(r"[^a-z0-9 ]", " ", re.sub(r"\s+", " ", n)).strip()


def _same(a, b):
    if a["lat"] is None or b["lat"] is None:
        return False
    d = haversine_m(a["lat"], a["lng"], b["lat"], b["lng"])
    if d > 120:
        return False
    na, nb = _norm(a["name"]), _norm(b["name"])
    if not na or not nb:
        return False
    score = fuzz.token_set_ratio(na, nb)
    return (score >= 85 and d <= 120) or (score >= 70 and d <= 40)


def group(records):
    recs = sorted(records, key=lambda r: (SOURCE_RANK.get(r["source"], 9), r["id"]))
    groups = []
    for r in recs:
        for g in groups:
            if any(_same(r, m) for m in g):
                g.append(r)
                break
        else:
            groups.append([r])
    return [combine(g) for g in groups]


def _gender(members):
    known = [m["gender"] for m in members if m["gender"] not in (None, "unknown")]
    if not known:
        return "unknown"
    if "campur" in known:
        return "campur"
    if "putra" in known:
        return "putra"
    return known[0]


def combine(members):
    p = members[0]
    priced = [m for m in members if m.get("price")]
    phones = [m["phone"] for m in sorted(members, key=lambda m: m["source"] != "gmaps") if m.get("phone")]
    rated = [m for m in members if m.get("rating")]
    best_rated = max(rated, key=lambda m: m.get("reviews") or 0) if rated else None
    facs = sorted({f for m in members for f in (m.get("facilities") or [])})
    photos = []
    for m in members:
        for u in m.get("photos") or []:
            if u not in photos:
                photos.append(u)
    return {
        "id": p["id"],
        "name": p["name"],
        "gender": _gender(members),
        "price": min(m["price"] for m in priced) if priced else None,
        "price_max": max(m["price"] for m in priced) if priced else None,
        "lat": p["lat"], "lng": p["lng"],
        "address": next((m["address"] for m in sorted(members, key=lambda m: m["source"] != "gmaps") if m.get("address")), None),
        "phone": phones[0] if phones else None,
        "rating": best_rated["rating"] if best_rated else None,
        "reviews": best_rated["reviews"] if best_rated else 0,
        "facilities": facs,
        "photos": photos[:16],
        "sources": sorted({m["source"] for m in members}, key=lambda s: SOURCE_RANK.get(s, 9)),
        "members": [{
            "id": m["id"], "fetched_at": m.get("fetched_at"), "source": m["source"], "name": m["name"], "gender": m["gender"], "price": m.get("price"),
            "price_note": m.get("price_note"), "url": m.get("url"), "facilities": m.get("facilities"),
            "facilities_raw": m.get("facilities_raw"), "room_size": m.get("room_size"),
            "available_room": m.get("available_room"), "description": m.get("description"),
        } for m in members],
    }
