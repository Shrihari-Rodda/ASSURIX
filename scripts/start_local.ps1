# Start ASSURIX locally (Windows): demo backend, ASSURIX backend, frontend.
$ErrorActionPreference = "Stop"
Set-Location (Join-Path $PSScriptRoot "..")
if (-not $env:FIXED) { $env:FIXED = "0" }
Start-Process python -ArgumentList "-m","uvicorn","demo_app.main:app","--host","127.0.0.1","--port","8001"
Start-Process python -ArgumentList "-m","uvicorn","backend.main:app","--host","127.0.0.1","--port","8000"
Start-Process npm -ArgumentList "run","dev","--","--host","127.0.0.1","--port","5174" -WorkingDirectory "frontend"
Write-Host "Demo: http://127.0.0.1:8001  Backend: http://127.0.0.1:8000  UI: http://127.0.0.1:5174"
