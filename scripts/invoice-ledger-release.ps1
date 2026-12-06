param(
    [Parameter(Mandatory)][string]$Destination,
    [string]$Revision = 'HEAD',
    [switch]$IncludeCompiledFrontend
)
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'invoice-ledger-python.ps1')
$python = Get-InvoiceLedgerPython
$root = Split-Path -Parent $PSScriptRoot
& $python (Join-Path $PSScriptRoot 'invoice-ledger-verify-lambda.py')
if ($LASTEXITCODE) { throw 'Build and verify the layer and functions first.' }
$commit = git -C $root rev-parse --verify "$Revision^{commit}" 2>$null
if ($LASTEXITCODE -or !$commit) { throw 'Commit the verified release in its Git checkout before archiving it.' }
$head = git -C $root rev-parse HEAD
if ($LASTEXITCODE -or $head -cne $commit) { throw 'The requested revision must match the verified checkout.' }
$dirty = git -C $root status --porcelain
if ($LASTEXITCODE -or $dirty) { throw 'Commit the tested source and lockfiles before creating a release.' }
$short = $commit.Substring(0, 12)
New-Item -ItemType Directory -Force -Path $Destination | Out-Null
$output = (Resolve-Path -LiteralPath $Destination).Path
$source = Join-Path $output "invoice-ledger-source-$short.zip"
git -C $root archive --format=zip --prefix=invoice-ledger/ --output=$source $commit
if ($LASTEXITCODE) { throw 'Source archive creation failed.' }
$files = @($source)
$pattern = '^invoice-ledger-(common|session|invoices|revisions|exports|originals|assets|presets-settings|import|backup-maintenance)-linux-x86_64\.zip$'
$artifacts = @(Get-ChildItem -LiteralPath (Join-Path $root '.invoice-ledger-artifacts') -File | Where-Object Name -CMatch $pattern)
if ($artifacts.Count -ne 10) { throw 'Expected exactly ten verified Lambda archives.' }
foreach ($artifact in $artifacts) {
    $copy = Join-Path $output ($artifact.BaseName + "-$short.zip")
    Copy-Item -LiteralPath $artifact.FullName -Destination $copy -Force
    $files += $copy
}
if ($IncludeCompiledFrontend) {
    $compiled = Join-Path $root 'frontend/build'
    if (!(Test-Path -LiteralPath (Join-Path $compiled 'index.html'))) { throw 'The manually compiled frontend is missing.' }
    if (Test-Path -LiteralPath (Join-Path $compiled 'runtime-config.json')) { throw 'Remove deployment-specific runtime configuration first.' }
    $frontend = Join-Path $output "invoice-ledger-frontend-$short.zip"
    Compress-Archive -Path (Join-Path $compiled '*') -DestinationPath $frontend -Force
    $files += $frontend
}
$lines = @("# InvoiceLedger commit $commit")
foreach ($file in $files) {
    $hash = (Get-FileHash -LiteralPath $file -Algorithm SHA256).Hash.ToLowerInvariant()
    $lines += "$hash  $([IO.Path]::GetFileName($file))"
}
$manifest = Join-Path $output "invoice-ledger-sha256-$short.txt"
[IO.File]::WriteAllLines($manifest, $lines, [Text.UTF8Encoding]::new($false))
Get-Item -LiteralPath ($files + $manifest) | Select-Object Name, Length
