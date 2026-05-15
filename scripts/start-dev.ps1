# ReelForge Dev Launcher
# Run this from the project root: .\scripts\start-dev.ps1

$root = Split-Path $PSScriptRoot -Parent

Write-Host "`n[1/5] Starting Redis..." -ForegroundColor Cyan
Start-Process -FilePath "redis-server" -ArgumentList "--port 6379" -WindowStyle Minimized

Start-Sleep -Seconds 1
$ping = redis-cli ping 2>$null
if ($ping -eq "PONG") {
    Write-Host "      Redis OK (port 6379)" -ForegroundColor Green
} else {
    Write-Host "      Redis failed to start!" -ForegroundColor Red
}

Write-Host "[2/5] Starting TTS Service (port 8000)..." -ForegroundColor Cyan
Start-Process -FilePath "python" `
    -ArgumentList "$root\apps\tts-service\src\main.py" `
    -WorkingDirectory "$root\apps\tts-service" `
    -WindowStyle Minimized

Write-Host "[3/5] Starting Whisper Service (port 8001)..." -ForegroundColor Cyan
Start-Process -FilePath "python" `
    -ArgumentList "$root\apps\whisper-service\main.py" `
    -WorkingDirectory "$root\apps\whisper-service" `
    -WindowStyle Minimized

Write-Host "[4/5] Starting Worker..." -ForegroundColor Cyan
Start-Process -FilePath "cmd" `
    -ArgumentList "/k", "cd /d `"$root\apps\worker`" && pnpm start" `
    -WindowStyle Normal

Write-Host "[5/5] Starting Web App (port 3033)..." -ForegroundColor Cyan
Start-Process -FilePath "cmd" `
    -ArgumentList "/k", "cd /d `"$root\apps\web`" && npx next dev -p 3033" `
    -WindowStyle Normal

Write-Host "`n All services starting. Open http://localhost:3033" -ForegroundColor Green
Write-Host " Worker logs: see Worker terminal window" -ForegroundColor Yellow
Write-Host " TTS/Whisper: running minimized in background" -ForegroundColor Yellow
