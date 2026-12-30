# Start the Windows-side LAN proxy for nonoed running in WSL.
# Run this from Windows PowerShell (can also be invoked from WSL via powershell.exe).
param(
  [int]$Port = 3002
)

$ErrorActionPreference = 'Stop'
$scriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$proxyScript = Join-Path $scriptDir 'tools\lan-proxy.js'

$listening = Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue |
  Where-Object { $_.LocalAddress -eq '0.0.0.0' }
if ($listening) {
  Write-Host "LAN proxy is already listening on 0.0.0.0:$Port (PID $($listening[0].OwningProcess))"
  exit 0
}

$env:PORT = "$Port"
Start-Process -FilePath 'node' -ArgumentList @($proxyScript) -WindowStyle Hidden
Start-Sleep -Milliseconds 800
if (Test-NetConnection -ComputerName 127.0.0.1 -Port $Port -InformationLevel Quiet -WarningAction SilentlyContinue) {
  Write-Host "LAN proxy started on port $Port."
  Write-Host "Open http://<this-PC-LAN-IP>:$Port/ from a device on the same network."
} else {
  Write-Warning "Started node, but port $Port did not open. Check that Node.js is in PATH."
  exit 1
}
