param([string]$Python, [string]$Wheelhouse)
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'invoice-ledger-python.ps1')
if (!$Python) { $Python = Get-InvoiceLedgerPython }
$arguments = @((Join-Path $PSScriptRoot 'invoice-ledger-package-lambda.py'))
if ($Wheelhouse) { $arguments += @('--wheelhouse', $Wheelhouse) }
& $Python @arguments
if ($LASTEXITCODE) { throw 'InvoiceLedger Linux Lambda packaging failed.' }
