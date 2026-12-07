param([Parameter(Mandatory)][string]$Profile, [ValidatePattern('^msmepetitions-[a-z0-9-]{1,100}$')][string]$Stack = 'msmepetitions-stack', [string]$IdToken)
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'invoice-ledger-aws.ps1')
$response = Invoke-InvoiceLedgerAws @('cloudformation','describe-stacks','--stack-name',$Stack,'--output','json') $Profile | ConvertFrom-Json
$url = ($response.Stacks[0].Outputs | Where-Object OutputKey -eq 'MsmepetitionsApiUrl').OutputValue
if (!$url -or $url -notmatch '^https://[a-z0-9]+\.execute-api\.us-east-1\.amazonaws\.com/prod$') { throw 'Unexpected API output.' }
try { Invoke-WebRequest -Uri "$url/api/msmepetitions/cases" -Method Get -ErrorAction Stop | Out-Null; throw 'Anonymous request unexpectedly succeeded.' }
catch { if (!$_.Exception.Response -or [int]$_.Exception.Response.StatusCode -notin @(401,403)) { throw } }
if ($IdToken) {
    $result = Invoke-RestMethod -Uri "$url/api/msmepetitions/cases" -Headers @{Authorization="Bearer $IdToken"}
    if ($null -eq $result.items) { throw 'Authenticated listing returned no items array.' }
    Write-Output 'Authenticated read-only listing passed.'
} else { Write-Output 'Anonymous access blocked. Supply IdToken privately for an authenticated read-only smoke check.' }
