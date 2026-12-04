[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)]
    [System.Net.IPAddress]$InstanceIp,
    [string]$KeyPath,
    [ValidatePattern('^[a-z0-9]([a-z0-9.-]*[a-z0-9])?$')]
    [string]$Domain = 'api.hottest100game.com',
    [Parameter(Mandatory = $true)]
    [System.Net.IPAddress]$HomeIp,
    [switch]$PackageOnly
)
$ErrorActionPreference = 'Stop'
$repo = Split-Path $PSScriptRoot -Parent
if (-not $KeyPath) {
    $KeyPath = Join-Path $env:USERPROFILE '.ssh\hottest100-admin.pem'
    if (-not (Test-Path -LiteralPath $KeyPath)) { $KeyPath = Join-Path $repo 'hottest100-admin.pem' }
}
if ($InstanceIp.AddressFamily -ne [System.Net.Sockets.AddressFamily]::InterNetwork -or
    $HomeIp.AddressFamily -ne [System.Net.Sockets.AddressFamily]::InterNetwork) {
    throw 'Use IPv4 addresses for InstanceIp and HomeIp.'
}
foreach ($command in @('tar', 'ssh', 'scp')) {
    if (-not (Get-Command $command -ErrorAction SilentlyContinue)) { throw "Missing command: $command" }
}
if (-not $PackageOnly) { $KeyPath = (Resolve-Path -LiteralPath $KeyPath).Path }
$taskTemp = Join-Path ([System.IO.Path]::GetTempPath()) ('hottest-deploy-' + [guid]::NewGuid().ToString('N'))
$stage = Join-Path $taskTemp 'bundle'
New-Item -ItemType Directory -Path (Join-Path $stage 'backend') -Force | Out-Null
New-Item -ItemType Directory -Path (Join-Path $stage 'deployment') -Force | Out-Null
try {
    # Explicit allowlist: never archive the repository, private keys, data or .env.
    foreach ($folder in @('pb_hooks', 'pb_migrations')) {
        New-Item -ItemType Directory -Path (Join-Path $stage "backend\$folder") -Force | Out-Null
        Get-ChildItem -LiteralPath (Join-Path $repo "backend\$folder") -Recurse -File -Filter '*.js' | ForEach-Object {
            $relative = $_.FullName.Substring((Join-Path $repo "backend\$folder").Length).TrimStart('\', '/')
            $target = Join-Path $stage "backend\$folder\$relative"
            New-Item -ItemType Directory -Path (Split-Path $target -Parent) -Force | Out-Null
            $content = [System.IO.File]::ReadAllText($_.FullName).Replace("`r`n", "`n")
            [System.IO.File]::WriteAllText($target, $content, [System.Text.UTF8Encoding]::new($false))
        }
    }
    foreach ($file in @('backend\pocketbase.service', 'deployment\install.sh', 'deployment\bootstrap.sh', 'deployment\prepare.sh')) {
        $content = [System.IO.File]::ReadAllText((Join-Path $repo $file)).Replace("`r`n", "`n")
        [System.IO.File]::WriteAllText((Join-Path $stage $file), $content, [System.Text.UTF8Encoding]::new($false))
    }
    $archive = Join-Path $taskTemp 'backend.tar.gz'
    & tar -czf $archive -C $stage backend deployment
    if ($LASTEXITCODE -ne 0) { throw 'Packaging failed.' }
    $digest = (Get-FileHash -LiteralPath $archive -Algorithm SHA256).Hash.ToLowerInvariant()
    if ($PackageOnly) {
        & tar -tzf $archive
        if ($LASTEXITCODE -ne 0) { throw 'Archive inspection failed.' }
        Write-Host "Package verified ($digest); no SSH or AWS changes made."
        return
    }
    $destination = "ec2-user@$InstanceIp"
    $sshOptions = @('-i', $KeyPath, '-o', 'IdentitiesOnly=yes', '-o', 'StrictHostKeyChecking=ask', '-o', 'ConnectTimeout=15', '-o', 'ServerAliveInterval=15', '-o', 'ServerAliveCountMax=3')
    # Keep OpenSSH's host fingerprint confirmation; never accept keys blindly.
    Write-Host 'Connecting to EC2. On the first connection, verify its host fingerprint in the EC2 system log before accepting.'
    $remote = "/home/ec2-user/hottest-upload-$([guid]::NewGuid().ToString('N'))"
    & ssh @sshOptions $destination "umask 077 && mkdir '$remote'"
    if ($LASTEXITCODE -ne 0) { throw 'SSH failed before OS setup. Check the key permissions, home IP firewall rule and connection output above.' }
    try {
        & scp @sshOptions $archive "${destination}:$remote/backend.tar.gz"
        if ($LASTEXITCODE -ne 0) { throw 'Upload failed.' }
        $remoteCommand = "cd '$remote' && echo '$digest  backend.tar.gz' | sha256sum --check && tar -xzf backend.tar.gz && bash -n deployment/bootstrap.sh && bash -n deployment/prepare.sh && bash -n deployment/install.sh && sudo bash deployment/prepare.sh && sudo bash deployment/install.sh '$Domain' '$HomeIp'"
        & ssh @sshOptions -t $destination $remoteCommand
        if ($LASTEXITCODE -ne 0) { throw 'Installation failed. Read the output above before retrying.' }
    }
    finally {
        # This exact generated path is confined to our remote staging directory.
        & ssh @sshOptions $destination "rm -rf -- '$remote'"
    }
    Write-Host "Deployed. Check https://$Domain/api/health after updating Route 53."
}
finally {
    $resolvedTemp = [System.IO.Path]::GetFullPath($taskTemp)
    $expectedParent = [System.IO.Path]::GetFullPath([System.IO.Path]::GetTempPath()).TrimEnd('\') + '\'
    if (-not $resolvedTemp.StartsWith($expectedParent, [System.StringComparison]::OrdinalIgnoreCase)) { throw 'Unexpected temporary directory.' }
    if (Test-Path -LiteralPath $resolvedTemp) { Remove-Item -LiteralPath $resolvedTemp -Recurse -Force }
}
