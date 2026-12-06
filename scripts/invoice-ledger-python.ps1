function Get-InvoiceLedgerPython {
    if ($env:INVOICE_LEDGER_PYTHON) { return $env:INVOICE_LEDGER_PYTHON }
    $venv = Join-Path (Split-Path -Parent $PSScriptRoot) 'backend/.venv/Scripts/python.exe'
    if (Test-Path -LiteralPath $venv) { return $venv }
    $installed = Join-Path $env:LOCALAPPDATA 'Programs/Python/Python313/python.exe'
    if (Test-Path -LiteralPath $installed) { return $installed }
    $command = Get-Command python.exe -ErrorAction SilentlyContinue
    if ($command -and $command.Source -notlike '*\Microsoft\WindowsApps\*') { return $command.Source }
    throw 'Set INVOICE_LEDGER_PYTHON to an installed Python 3.13 interpreter.'
}
