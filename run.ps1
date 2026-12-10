# Kos Map: setup sekali lalu jalankan server di http://localhost:8000
$ErrorActionPreference = "Stop"
Set-Location $PSScriptRoot

if (-not (Test-Path ".venv")) {
    Write-Host "Membuat virtualenv..."
    python -m venv .venv
}
$py = ".\.venv\Scripts\python.exe"
& $py -m pip install -q -r requirements.txt
& $py -m playwright install chromium

Write-Host ""
Write-Host "Kos Map berjalan di http://localhost:8000  (Ctrl+C untuk berhenti)"
Start-Process "http://localhost:8000"
& $py -m uvicorn backend.app:app --host 127.0.0.1 --port 8000
