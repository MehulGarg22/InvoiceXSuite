param(
    [Parameter(Mandatory)][string]$Profile,
    [ValidatePattern('^msmepetitions-[a-z0-9-]{1,100}$')][string]$Stack = 'msmepetitions-stack',
    [string]$IdToken,
    [ValidatePattern('^https://[a-zA-Z0-9.-]+(:[0-9]+)?$')][string]$FrontendOrigin = 'https://mybillers.netlify.app'
)
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'invoice-ledger-aws.ps1')
$response = Invoke-InvoiceLedgerAws @('cloudformation','describe-stacks','--stack-name',$Stack,'--output','json') $Profile | ConvertFrom-Json
$url = ($response.Stacks[0].Outputs | Where-Object OutputKey -eq 'MsmepetitionsApiUrl').OutputValue
if (!$url -or $url -notmatch '^https://[a-z0-9]+\.execute-api\.us-east-1\.amazonaws\.com/prod$') { throw 'Unexpected API output.' }
foreach ($resource in @('cases','recoveries')) {
    try {
        Invoke-WebRequest -Uri "$url/api/msmepetitions/$resource" -Method Get -TimeoutSec 30 -ErrorAction Stop | Out-Null
        throw "Anonymous request unexpectedly succeeded for $resource."
    } catch {
        if (!$_.Exception.Response -or [int]$_.Exception.Response.StatusCode -notin @(401,403)) { throw }
    }
    if ($IdToken) {
        $result = Invoke-RestMethod -Uri "$url/api/msmepetitions/$resource" -Headers @{Authorization="Bearer $IdToken"} -TimeoutSec 30
        if ($null -eq $result.items) { throw "Authenticated $resource listing returned no items array." }
        Write-Output "$resource authenticated read-only listing passed."
    } else {
        Write-Output "$resource anonymous access blocked. Supply IdToken privately for an authenticated read-only check."
    }
    $cors = Invoke-WebRequest -Uri "$url/api/msmepetitions/$resource" -Method Options -TimeoutSec 30 -Headers @{Origin=$FrontendOrigin; 'Access-Control-Request-Method'='GET'}
    if ($cors.Headers['Access-Control-Allow-Origin'] -ne $FrontendOrigin) { throw "CORS failed for $resource." }
    Write-Output "$resource allowed-origin CORS check passed."
}
