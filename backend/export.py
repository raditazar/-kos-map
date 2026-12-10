import io

from openpyxl import Workbook
from openpyxl.styles import Font, PatternFill
from openpyxl.utils import get_column_letter

from .facilities import LABELS

HEAD = ["Skor cocok", "Skor data", "Waktu gabungan 60:40 (mnt)", "Nama", "Tipe","Harga min (Rp/bln)", "Harga max (Rp/bln)", "Ke AXA (mnt)", "Rute ke AXA",
        "Ke CEO (mnt)", "Rute ke CEO", "Ke Menara Palma (mnt)", "Rute ke Menara Palma", "Stasiun terdekat", "Jarak stasiun (m)", "Telepon", "Rating", "Ulasan",
        "Fasilitas", "Alamat", "Sumber", "Link", "Status shortlist", "Catatan", "Lat", "Lng"]


def _row(k):
    t = k["travel"]["offices"]
    sl = k.get("shortlist") or {}
    links = " | ".join(m["url"] for m in k["members"] if m.get("url"))
    return [k["match"]["score"], k["completeness"]["score"], k["match"]["blended_minutes"], k["name"], k["gender"], k["price"], k["price_max"], t["axa"]["minutes"], t["axa"]["route"],
            t["ceo"]["minutes"], t["ceo"]["route"], t["palma"]["minutes"], t["palma"]["route"], k["travel"]["nearest_station"]["name"],
            k["travel"]["nearest_station"]["meters"], k["phone"], k["rating"], k["reviews"],
            ", ".join(LABELS.get(f, f) for f in k["facilities"]), k["address"], ", ".join(k["sources"]), links,
            sl.get("status"), sl.get("note"), k["lat"], k["lng"]]


def _sheet(ws, items):
    ws.append(HEAD)
    for c in ws[1]:
        c.font = Font(name="Arial", bold=True)
        c.fill = PatternFill("solid", fgColor="DDEBF7")
    for k in items:
        ws.append(_row(k))
    for row in ws.iter_rows(min_row=2):
        for c in row:
            c.font = Font(name="Arial")
        row[5].number_format = row[6].number_format = '"Rp"#,##0'
    widths = [10, 10, 12, 38, 9, 14, 14, 9, 60, 9, 60, 9, 60, 24, 10, 16, 7, 8, 50, 50, 18, 60, 14, 40, 11, 11]
    for i, w in enumerate(widths, 1):
        ws.column_dimensions[get_column_letter(i)].width = w
    ws.freeze_panes = "B2"
    ws.auto_filter.ref = ws.dimensions


def build(items):
    wb = Workbook()
    ws = wb.active
    ws.title = "Kos"
    _sheet(ws, items)
    _sheet(wb.create_sheet("Shortlist"), [k for k in items if k.get("shortlist")])
    note = wb.create_sheet("Catatan")
    for line in ["Waktu tempuh = estimasi kasar (jalan 80 m/mnt, ojek 20 km/jam, waktu MRT/LRT perkiraan), bukan data real-time.",
                 "Harga dan ketersediaan dari listing; konfirmasi langsung ke pemilik/pengelola.",
                 "Tipe 'unknown' = sumber (biasanya Google Maps) tidak menyebut putra/putri/campur."]:
        note.append([line])
    buf = io.BytesIO()
    wb.save(buf)
    return buf.getvalue()
