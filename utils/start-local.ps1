$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $PSScriptRoot
$backendDir = Join-Path $projectRoot 'backend'
$env:HOTTEST_LOCAL = '1'
Set-Location -LiteralPath $backendDir
& .\pocketbase.exe migrate up --dir=pb_local_data --migrationsDir=pb_migrations --hooksDir=pb_hooks
if ($LASTEXITCODE -ne 0) { throw 'Local database migration failed.' }
& .\pocketbase.exe serve --http=127.0.0.1:8090 --dir=pb_local_data --migrationsDir=pb_migrations --hooksDir=pb_hooks --automigrate=false
