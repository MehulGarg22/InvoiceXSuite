param(
    [Parameter(Mandatory)][string]$Profile,
    [string]$Stack = 'invoice-ledger-stack',
    [string]$Directory,
    [switch]$ConfigureOnly,
    [switch]$ApprovedFreeAccount
)
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'invoice-ledger-aws.ps1')
if (!$ConfigureOnly -and !$ApprovedFreeAccount) { throw 'Owner publication approval and Free-plan verification are required.' }
$root = Split-Path -Parent $PSScriptRoot
if (!$Directory) { $Directory = Join-Path $root 'frontend/build' }
$values = Get-InvoiceLedgerOutputs $Stack $Profile
if ($values.InvoiceLedgerFrontendBucketName -cnotmatch '^invoice-ledger-frontend-[0-9]{12}-us-east-1-[a-z0-9]{3,10}$' -or
    $values.InvoiceLedgerApiUrl -cnotmatch '^https://[a-z0-9]+\.execute-api\.us-east-1\.amazonaws\.com/prod$' -or
    $values.InvoiceLedgerUserPoolId -cnotmatch '^us-east-1_[A-Za-z0-9]+$' -or
    $values.InvoiceLedgerClientId -cnotmatch '^[a-z0-9]{8,128}$') { throw 'Unexpected InvoiceLedger stack configuration.' }
if ($ConfigureOnly) {
    $settings = @(
        "REACT_APP_UserPoolId=$($values.InvoiceLedgerUserPoolId)"
        "REACT_APP_ClientId=$($values.InvoiceLedgerClientId)"
        "REACT_APP_BASE_URL=$($values.InvoiceLedgerApiUrl)"
    )
    $configPath = Join-Path $root 'frontend/.env'
    $existing = @(Get-Content -LiteralPath $configPath -ErrorAction Stop | Where-Object { $_ -notmatch '^(REACT_APP_UserPoolId|REACT_APP_ClientId|REACT_APP_BASE_URL)=' })
    [IO.File]::WriteAllLines($configPath, ($existing + $settings), [Text.UTF8Encoding]::new($false))
    Write-Output 'Saved the stack configuration. Build the frontend manually when it is ready for publication.'
    return
}
$index = Join-Path $Directory 'index.html'
if (!(Test-Path -LiteralPath $index)) { throw 'Configure and build the frontend manually first.' }
$javascript = Get-ChildItem -LiteralPath (Join-Path $Directory 'static/js') -Filter '*.js' -File
$compiled = ($javascript | ForEach-Object { Get-Content -LiteralPath $_.FullName -Raw }) -join ''
foreach ($key in 'InvoiceLedgerUserPoolId','InvoiceLedgerClientId','InvoiceLedgerApiUrl') {
    if (!$compiled.Contains($values[$key])) { throw 'Compiled frontend configuration does not match this stack.' }
}
Assert-InvoiceLedgerFreeAccount $Profile
$bucket = 's3://' + $values.InvoiceLedgerFrontendBucketName
Invoke-InvoiceLedgerAws @('s3', 'sync', (Join-Path $Directory 'static'), "$bucket/static", '--cache-control', 'public,max-age=31536000,immutable', '--only-show-errors') $Profile
Get-ChildItem -LiteralPath $Directory -File | Where-Object { $_.Name -ne 'index.html' } | ForEach-Object {
    Invoke-InvoiceLedgerAws @('s3', 'cp', $_.FullName, "$bucket/$($_.Name)", '--cache-control', 'no-cache', '--only-show-errors') $Profile
}
Invoke-InvoiceLedgerAws @('s3', 'cp', $index, "$bucket/index.html", '--content-type', 'text/html', '--cache-control', 'no-cache', '--only-show-errors') $Profile
Invoke-InvoiceLedgerAws @('cloudfront', 'create-invalidation', '--distribution-id', $values.InvoiceLedgerDistributionId, '--paths', '/*') $Profile
