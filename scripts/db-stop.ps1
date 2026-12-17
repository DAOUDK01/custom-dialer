# Stops the local development PostgreSQL server started by db-start.ps1.
# Usage:  powershell -ExecutionPolicy Bypass -File scripts\db-stop.ps1

$ErrorActionPreference = 'Stop'
$bin  = if ($env:PG_BIN)  { $env:PG_BIN }  else { 'C:\Program Files\PostgreSQL\18\bin' }
$data = if ($env:PG_DATA) { $env:PG_DATA } else { 'D:\.dev-data\postgres18' }

& "$bin\pg_ctl.exe" -D $data -m fast stop
