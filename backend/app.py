from pathlib import Path
from typing import List, Optional

from fastapi import FastAPI, HTTPException
from fastapi.responses import FileResponse, Response
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from . import db, export, jobs, merge, scoring, transit
from .facilities import LABELS

FRONTEND = Path(__file__).resolve().parent.parent / "frontend"

app = FastAPI(title="Kos Map")
db.init()

PRESETS = [
    {"name": "AXA Tower (Kuningan)", "lat": -6.2244877, "lng": 106.8286608, "radius_m": 1200},
    {"name": "MRT Setiabudi Astra", "lat": -6.2088638, "lng": 106.8214953, "radius_m": 1000},
    {"name": "MRT Bendungan Hilir", "lat": -6.215, "lng": 106.81795, "radius_m": 900},
    {"name": "LRT Rasuna Said", "lat": -6.2225265, "lng": 106.8324753, "radius_m": 900},
    {"name": "MRT Fatmawati / CEO Building", "lat": -6.2917142, "lng": 106.7974048, "radius_m": 1500},
    {"name": "MRT Cipete Raya", "lat": -6.2782646, "lng": 106.797322, "radius_m": 1000},
]


class ScanReq(BaseModel):
    lat: float
    lng: float
    radius_m: int = Field(1000, ge=200, le=3000)
    price_min: int = 1_000_000
    price_max: int = 3_500_000
    sources: List[str] = list(jobs.ALL_SOURCES)


class ShortlistReq(BaseModel):
    kos_id: str
    status: Optional[str] = None
    note: Optional[str] = ""


class ExportReq(BaseModel):
    ids: List[str]
    scan_ids: List[int]


@app.get("/api/config")
def config():
    bal = transit.balanced_station(scoring.AXA_SHARE)
    presets = [{"name": f"Titik seimbang 60:40 · {bal['name']}", "lat": bal["lat"], "lng": bal["lng"],
                "radius_m": 1200, "balanced": True}] + PRESETS
    return {
        "offices": transit.OFFICES, "transit": transit.geojson(), "presets": presets, "facilities": LABELS,
        "balanced_point": bal,
        "scoring": {
            "completeness_weights": scoring.COMPLETENESS_WEIGHTS, "match_weights": scoring.MATCH_WEIGHTS,
            "default_required": scoring.DEFAULT_REQUIRED, "axa_share": scoring.AXA_SHARE,
            "loc_full": scoring.LOC_FULL, "loc_zero": scoring.LOC_ZERO,
            "price_full": scoring.PRICE_FULL, "price_low": scoring.PRICE_LOW,
        },
    }


@app.post("/api/scan")
def start_scan(req: ScanReq):
    sources = [s for s in req.sources if s in jobs.ALL_SOURCES]
    if not sources:
        raise HTTPException(400, "Pilih minimal satu sumber")
    sid = db.create_scan(req.lat, req.lng, req.radius_m, req.price_min, req.price_max)
    db.update_scan(sid, progress={"sources": {s: {"status": "menunggu", "count": 0} for s in sources}, "log": []})
    jobs.start(sid, req.lat, req.lng, req.radius_m, req.price_min, req.price_max, sources)
    return {"scan_id": sid}


@app.get("/api/scan/{scan_id}")
def scan_status(scan_id: int):
    s = db.get_scan(scan_id)
    if not s:
        raise HTTPException(404)
    return s


@app.get("/api/scans")
def scans():
    return db.list_scans()


def _items(scan_ids, include_shortlist=False):
    ids = set(db.scan_kos_ids(scan_ids)) if scan_ids else set()
    sl = db.shortlist_all()
    if include_shortlist:
        ids |= {k for k, v in sl.items() if v.get("status")}
    recs = [r for r in db.all_kos() if r["id"] in ids]
    out = []
    for g in merge.group(recs):
        if g["lat"] is None:  # putri is kept; the UI filters by type
            continue
        g["travel"] = transit.travel_info(g["lat"], g["lng"])
        g["shortlist"] = next((sl[m["id"]] for m in g["members"] if m["id"] in sl), None)
        g["completeness"] = scoring.completeness(g)
        g["match"] = scoring.match(g)  # default required facilities; the UI recomputes when they change
        out.append(g)
    return out


@app.get("/api/kos")
def kos(scan_ids: str = "", shortlist: bool = False):
    """Kos from the given scans; with shortlist=1, also every shortlisted kos, whatever scan found it."""
    ids = [int(x) for x in scan_ids.split(",") if x.strip().isdigit()]
    return _items(ids, include_shortlist=shortlist)


@app.get("/api/shortlist")
def shortlist_list():
    return [{"kos_id": k, **v} for k, v in db.shortlist_all().items() if v.get("status")]


@app.post("/api/shortlist")
def shortlist(req: ShortlistReq):
    db.shortlist_set(req.kos_id, req.status, req.note)
    return {"ok": True}


@app.post("/api/export")
def export_xlsx(req: ExportReq):
    wanted = set(req.ids)
    items = [k for k in _items(req.scan_ids, include_shortlist=True) if k["id"] in wanted]
    order = {kid: i for i, kid in enumerate(req.ids)}
    items.sort(key=lambda k: order.get(k["id"], 0))
    return Response(export.build(items),
                    media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                    headers={"Content-Disposition": 'attachment; filename="kos-map.xlsx"'})


@app.get("/")
def index():
    return FileResponse(FRONTEND / "index.html")


app.mount("/static", StaticFiles(directory=FRONTEND), name="static")
