# Starts the local development PostgreSQL server whose data lives on drive D
# (D:\.dev-data\postgres18, port 5432, user "dialer"). Uses the PostgreSQL 18
# binaries installed on this machine; does not touch any other PostgreSQL
# server (e.g. the Windows service on port 5000).
#
# Usage (from anywhere):  powershell -ExecutionPolicy Bypass -File scripts\db-start.ps1

$ErrorActionPreference = 'Stop'
$bin  = if ($env:PG_BIN)  { $env:PG_BIN }  else { 'C:\Program Files\PostgreSQL\18\bin' }
$data = if ($env:PG_DATA) { $env:PG_DATA } else { 'D:\.dev-data\postgres18' }
$log  = Join-Path (Split-Path $data -Parent) 'postgres18.log'

if (-not (Test-Path (Join-Path $data 'PG_VERSION'))) {
  throw "No PostgreSQL data directory at $data. See README > Local database on drive D."
}

& "$bin\pg_isready.exe" -h localhost -p 5432 -q
if ($LASTEXITCODE -eq 0) { Write-Host 'PostgreSQL is already running on localhost:5432'; exit 0 }

# Start-Process detaches the server from this console, so closing the
# terminal does not stop the database.
Start-Process -FilePath "$bin\pg_ctl.exe" `
  -ArgumentList @('-D', "`"$data`"", '-l', "`"$log`"", 'start') `
  -WindowStyle Hidden

for ($i = 0; $i -lt 30; $i++) {
  Start-Sleep -Milliseconds 500
  & "$bin\pg_isready.exe" -h localhost -p 5432 -q
  if ($LASTEXITCODE -eq 0) { Write-Host "PostgreSQL started on localhost:5432 (data: $data)"; exit 0 }
}
throw "PostgreSQL did not become ready in 15s. Check the log: $log"
