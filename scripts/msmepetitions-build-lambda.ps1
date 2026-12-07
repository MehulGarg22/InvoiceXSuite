param([string]$Python, [string]$Wheelhouse)
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'invoice-ledger-python.ps1')
if (!$Python) { $Python = Get-InvoiceLedgerPython }
# Includes independent Petitions and Recovery functions. Shared dependencies are built using the established Linux-only packager.
& (Join-Path $PSScriptRoot 'invoice-ledger-build-lambda.ps1') -Python $Python -Wheelhouse $Wheelhouse
if ($LASTEXITCODE) { throw 'Shared layer build failed.' }
& $Python (Join-Path $PSScriptRoot 'msmepetitions-package-lambda.py')
if ($LASTEXITCODE) { throw 'MSME Petitions and Recovery packaging failed.' }
& $Python (Join-Path $PSScriptRoot 'msmepetitions-verify-lambda.py')
if ($LASTEXITCODE) { throw 'MSME Petitions and Recovery artifact verification failed.' }
