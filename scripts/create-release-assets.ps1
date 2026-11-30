param(
    [Parameter(Mandatory = $true)]
    [ValidatePattern('^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$')]
    [string]$Version,
    [switch]$SignUpdate
)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$executable = Join-Path $root 'artifacts\installer\Profiled.exe'
$releaseDirectory = Join-Path $root "artifacts\releases\$Version"
if (-not (Test-Path -LiteralPath $executable)) {
    throw 'Build the portable EXE with scripts/package.ps1 before creating release assets.'
}
$actualVersion = (Get-Item -LiteralPath $executable).VersionInfo.ProductVersion.Split('+')[0]
if ($actualVersion -ne $Version) {
    throw "Package version $actualVersion does not match release version $Version."
}
New-Item -ItemType Directory -Force -Path $releaseDirectory | Out-Null
$releaseExe = Join-Path $releaseDirectory 'Profiled.exe'
$archive = Join-Path $releaseDirectory 'Profiled-win-x64.zip'
Copy-Item -LiteralPath $executable -Destination $releaseExe -Force
$license = Join-Path $releaseDirectory 'LICENSE.txt'
$notices = Join-Path $releaseDirectory 'THIRD_PARTY_NOTICES.txt'
$generatedNotices = Join-Path $root 'artifacts\licenses\THIRD_PARTY_NOTICES.txt'
if (-not (Test-Path -LiteralPath $generatedNotices)) {
    throw 'Build the package first to generate third-party notices.'
}
Copy-Item -LiteralPath (Join-Path $root 'LICENSE') -Destination $license -Force
Copy-Item -LiteralPath $generatedNotices -Destination $notices -Force
Compress-Archive -LiteralPath @($releaseExe, $license, $notices) -DestinationPath $archive -CompressionLevel Optimal -Force
if ($SignUpdate) {
    if ($Version -notmatch '\A(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\z') {
        throw 'Signed self-update manifests require a stable semantic version.'
    }
    if (-not $env:PROFILED_UPDATE_SIGNING_KEY -or -not $env:PROFILED_UPDATE_PUBLIC_KEY) {
        throw 'Set the Profiled signing secret and matching public key before publishing a stable release.'
    }
    $rsa = [Security.Cryptography.RSA]::Create()
    $private = [Convert]::FromBase64String($env:PROFILED_UPDATE_SIGNING_KEY)
    try {
        $consumed = 0
        $rsa.ImportPkcs8PrivateKey($private, [ref]$consumed)
        if ($consumed -ne $private.Length -or $rsa.KeySize -lt 3072 -or $rsa.KeySize -gt 4096 -or
            [Convert]::ToBase64String($rsa.ExportSubjectPublicKeyInfo()) -cne $env:PROFILED_UPDATE_PUBLIC_KEY) {
            throw 'The RSA signing key does not match the pinned public key or key size requirements.'
        }
        $manifest = [ordered]@{
            schema = 1
            repository = 'MBllcode/Profiled'
            version = $Version
            asset = 'Profiled.exe'
            size = (Get-Item -LiteralPath $releaseExe).Length
            sha256 = (Get-FileHash -LiteralPath $releaseExe -Algorithm SHA256).Hash.ToLowerInvariant()
        } | ConvertTo-Json -Compress
        $bytes = [Text.Encoding]::UTF8.GetBytes($manifest)
        $signature = $rsa.SignData($bytes, [Security.Cryptography.HashAlgorithmName]::SHA256,
            [Security.Cryptography.RSASignaturePadding]::Pss)
        [IO.File]::WriteAllBytes((Join-Path $releaseDirectory 'Profiled-update.json'), $bytes)
        [IO.File]::WriteAllBytes((Join-Path $releaseDirectory 'Profiled-update.sig'), $signature)
    }
    finally {
        [Array]::Clear($private)
        $rsa.Dispose()
    }
}
Write-Host "Release assets: $releaseDirectory"
