# Kos Map

Web app lokal untuk mencari kos **putra dan campur** di satu peta. Data diambil saat kamu menekan **Scan lokasi ini**, dari tiga sumber:

| Sumber | Yang diambil | Catatan |
|---|---|---|
| Mamikos | harga, tipe putra/campur, fasilitas lengkap, foto, ukuran kamar, sisa kamar | Nomor pemilik tidak tersedia (chat lewat Mamikos) |
| Google Maps | nomor telepon, rating, ulasan, alamat, foto | Harga tidak ada. Tipe ditebak dari nama, kalau tidak bisa ditebak jadi "Belum diketahui" |
| Rukita | harga mulai, tipe, fasilitas, foto | Diambil lewat sitemap resmi karena halaman pencarian dilarang di robots.txt |

Listing yang sama dari beberapa sumber digabung otomatis (nama mirip dan lokasi < 120 m). Kos putri disembunyikan.

## Menjalankan

```powershell
.\run.ps1
```

Skrip ini membuat virtualenv, meng-install dependency dan Chromium (Playwright), lalu membuka `http://localhost:8000`.

## Cara pakai

1. Klik peta atau pilih preset (misalnya AXA Tower atau MRT Setiabudi Astra), atur radius, lalu klik **Scan lokasi ini**. Scan radius 1 km butuh sekitar 3–8 menit. Google Maps paling lama karena tiap tempat dibuka satu per satu.
2. Hasil tersimpan di `data/kos.db`. Scan berikutnya di area yang sama memakai cache 7 hari. Beberapa hasil scan bisa ditampilkan sekaligus lewat checkbox.
3. Atur filter: tipe, harga, fasilitas, dan waktu maksimal ke AXA atau CEO Building. Urutkan hasilnya, lalu klik marker atau item di daftar untuk membuka detail.
4. Di panel detail kamu bisa memberi status shortlist dan catatan. **Ekspor Excel** menyimpan semua hasil yang sedang tampil, ditambah sheet khusus shortlist.

## Catatan

- Waktu tempuh adalah **estimasi kasar**: jalan kaki 80 m/menit, ojek 20 km/jam, waktu MRT/LRT perkiraan (lihat `data/transit.json`). Bukan data real-time.
- Kalau sebuah situs menampilkan CAPTCHA atau blokir, scraper sumber itu berhenti dan statusnya terlihat di panel scan. Tidak ada upaya mem-bypass.
- Hanya untuk penggunaan pribadi dengan volume rendah. Scan berjalan satu per satu dengan jeda antar-permintaan.
- Kalau struktur situs berubah, perbaiki selector di `backend/scrapers/<sumber>.py`.

## Struktur

```
backend/   app.py (API), jobs.py (scan di background), scrapers/, merge.py, transit.py, export.py, db.py
frontend/  index.html, app.js, style.css (Leaflet + OpenStreetMap)
data/      transit.json, offices.json, kos.db (dibuat otomatis)
spikes/    skrip uji: run_scan.py (scan dari CLI), geocode.py
```
