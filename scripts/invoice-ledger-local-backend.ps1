param([ValidateRange(1, 65535)][int]$Port = 8000)
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'invoice-ledger-python.ps1')
$root = Split-Path -Parent $PSScriptRoot
$backend = Join-Path $root 'backend'
$python = Join-Path $backend '.venv/Scripts/python.exe'
if (!(Test-Path -LiteralPath $python)) {
    & (Get-InvoiceLedgerPython) -m venv (Join-Path $backend '.venv')
    if ($LASTEXITCODE) { throw 'Creating the Python 3.13 environment failed.' }
    & $python -m pip --no-cache-dir install -r (Join-Path $backend 'requirements.txt')
    if ($LASTEXITCODE) { throw 'Installing backend dependencies failed.' }
}
& $python -B (Join-Path $backend 'local_server.py') --port $Port
if ($LASTEXITCODE) { throw 'InvoiceLedger local backend failed.' }
