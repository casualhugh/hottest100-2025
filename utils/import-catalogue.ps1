[CmdletBinding()]
param(
    [string]$PocketBaseUrl = 'https://api.hottest100game.com',
    [string]$File = 'data/import-2026.json',
    [switch]$Apply,
    [switch]$OverwriteRules
)
$ErrorActionPreference = 'Stop'
$repo = Split-Path $PSScriptRoot -Parent
if (-not [System.IO.Path]::IsPathRooted($File)) { $File = Join-Path $repo $File }
$File = (Resolve-Path -LiteralPath $File).Path
$importer = Join-Path $PSScriptRoot 'import-catalogue.mjs'
if (-not $Apply -and -not $OverwriteRules) {
    & node $importer $File
    if ($LASTEXITCODE -ne 0) { throw 'Catalogue preview failed.' }
    return
}
if (([uri]$PocketBaseUrl).Scheme -ne 'https') { throw 'Use an HTTPS PocketBase URL for admin login.' }
Write-Host "Catalogue target: $PocketBaseUrl"
$credentials = Get-Credential -Message 'Enter your PocketBase superuser email and password'
if (-not $credentials) { throw 'Login cancelled.' }
$previousUrl = $env:PB_URL
$previousToken = $env:PB_ADMIN_TOKEN
try {
    $body = @{ identity = $credentials.UserName; password = $credentials.GetNetworkCredential().Password } | ConvertTo-Json
    $auth = Invoke-RestMethod -Uri ($PocketBaseUrl.TrimEnd('/') + '/api/collections/_superusers/auth-with-password') -Method Post -ContentType 'application/json' -Body $body
    if (-not $auth.token) { throw 'PocketBase did not return an admin token.' }
    $env:PB_URL = $PocketBaseUrl.TrimEnd('/')
    $env:PB_ADMIN_TOKEN = $auth.token
    if ($OverwriteRules) {
        & node $importer $File --overwrite-rules
        if ($LASTEXITCODE -ne 0) { throw 'Rule overwrite preview failed.' }
        if (-not $Apply) { return }
        if ((Read-Host 'Type OVERWRITE to replace the rules shown in the preview') -cne 'OVERWRITE') { return }
        & node $importer $File --apply --overwrite-rules
    } else {
        & node $importer $File --apply
    }
    if ($LASTEXITCODE -ne 0) { throw 'Catalogue import failed. Fix the reported error and rerun to resume.' }
} finally {
    $env:PB_URL = $previousUrl
    $env:PB_ADMIN_TOKEN = $previousToken
    $body = $null
    $auth = $null
    $credentials = $null
}
