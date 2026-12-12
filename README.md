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

1. Pilih lokasi dari pencarian atau klik langsung bagian kosong peta. Untuk memilih titik di atas marker yang sudah ada, tekan **Tandai titik** lalu klik peta. Untuk mengubah titik setelah menggeser peta, pilih **Gunakan pusat peta**.
2. Atur radius dan harga, lalu tekan **Scan area**. Harga dipakai untuk pencarian Mamikos dan penyaringan daftar. Perubahan filter hanya memperbarui tampilan sampai scan berikutnya.
3. Tombol pengaturan di samping radius memilih sumber dan menyediakan **Scan ulang dari sumber**. Daftar lengkap Mamikos, sitemap Rukita, dan area Google Maps yang terkonfirmasi lengkap disimpan 24 jam. Cache detail berlaku tujuh hari.
4. Hasil muncul bertahap. Pembatalan menunggu permintaan yang sedang diproses dan mempertahankan hasil yang sudah tersimpan. Dari **Riwayat**, centang beberapa scan untuk menggabungkannya atau ulangi sumber yang gagal. Jika dibatasi situs, tunggu sebelum mencoba lagi.
5. Klik kos untuk membuka detail di panel kiri. Seret pemisah untuk mengubah lebarnya. Ikon penanda di sebelah tombol scan menyimpan lokasi dan filter di browser. Shortlist dan catatan disimpan di SQLite.
6. Gunakan **Bandingkan** untuk dua sampai empat kos. **Ekspor** membuat Excel untuk hasil yang terlihat dan shortlist.

Pintasan keyboard meliputi `/` untuk pencarian, tombol panah atas dan bawah untuk berpindah kos, Enter untuk membuka, Esc untuk kembali, S untuk menyimpan atau menghapus dari shortlist, serta C untuk membandingkan.

## Pengujian

Jalankan `python -m unittest spikes.test_scan` untuk tes offline dengan SQLite sementara. Dengan aplikasi aktif, gunakan `python spikes/ui_check.py <folder-output> <id-scan>` untuk pengujian Chromium. Pilih scan yang memiliki minimal tiga kos terlihat dan beberapa kos dengan data minim. Tes ini menyimpan tangkapan layar dan berkas Excel di folder output.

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
