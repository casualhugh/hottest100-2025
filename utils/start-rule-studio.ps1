param([switch]$Background)

$ErrorActionPreference = 'Stop'
Set-Location (Join-Path $PSScriptRoot '..')
if ($Background) {
    $studioPort = if ($env:STUDIO_PORT) { $env:STUDIO_PORT } else { '8787' }
    $studioUrl = "http://127.0.0.1:$studioPort"
    try {
        $null = Invoke-RestMethod "$studioUrl/api/state" -TimeoutSec 2
        Write-Host "Rule Studio is already running: $studioUrl"
        exit 0
    } catch { }
    $studioRoot = (Get-Location).Path
    $nodePath = (Get-Command node -CommandType Application | Select-Object -First 1).Source
    $null = New-Item -ItemType Directory -Path (Join-Path $studioRoot 'data') -Force
    $studioProcess = Start-Process -FilePath $nodePath -ArgumentList 'rule-studio/server.mjs' -WorkingDirectory $studioRoot -WindowStyle Hidden -RedirectStandardOutput (Join-Path $studioRoot 'data/rule-studio.log') -RedirectStandardError (Join-Path $studioRoot 'data/rule-studio-error.log') -PassThru
    for ($attempt = 0; $attempt -lt 30; $attempt++) {
        Start-Sleep -Milliseconds 200
        try {
            $null = Invoke-RestMethod "$studioUrl/api/state" -TimeoutSec 2
            Write-Host "Rule Studio is running in the background: $studioUrl (PID $($studioProcess.Id))"
            exit 0
        } catch { }
        if ($studioProcess.HasExited) { throw 'Rule Studio exited. Check data/rule-studio-error.log.' }
    }
    throw 'Rule Studio did not respond. Check data/rule-studio-error.log.'
}
node rule-studio/server.mjs
