param(
    [Parameter(Mandatory)][string]$Profile,
    [string]$Stack = 'invoice-ledger-stack',
    [switch]$FrontendUploaded
)
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'invoice-ledger-aws.ps1')
$values = Get-InvoiceLedgerOutputs $Stack $Profile
$api = $values.InvoiceLedgerApiUrl
$apiId = $values.InvoiceLedgerApiId
$origin = $values.InvoiceLedgerFrontendUrl
if ($apiId -cnotmatch '^[a-z0-9]+$' -or $api -cne "https://$apiId.execute-api.us-east-1.amazonaws.com/prod" -or
    $origin -cnotmatch '^https://[a-z0-9]+\.cloudfront\.net$') { throw 'Unexpected REST API or frontend origin.' }
$resources = Invoke-InvoiceLedgerAws @('apigateway', 'get-resources', '--rest-api-id', $apiId, '--embed', 'methods', '--output', 'json') $Profile | ConvertFrom-Json
$root = Split-Path -Parent $PSScriptRoot
$template = Get-Content -Raw -LiteralPath (Join-Path $root 'infrastructure/template.yaml')
$expected = [regex]::Matches($template, "(?m)^\s+Method: (GET|POST|PUT|PATCH|DELETE)\r?\n\s+Path: '([^']+)'") |
    ForEach-Object { $_.Groups[1].Value + ' ' + $_.Groups[2].Value }
$live = foreach ($resource in $resources.items) {
    if (!$resource.resourceMethods) { continue }
    foreach ($method in $resource.resourceMethods.PSObject.Properties) {
        $path = $resource.path
        if ($method.Name -eq 'OPTIONS') {
            if ($method.Value.authorizationType -ne 'NONE') { throw "CORS preflight requires public OPTIONS on $path." }
            continue
        }
        if ($method.Value.authorizationType -ne 'COGNITO_USER_POOLS' -or !$method.Value.authorizerId -or
            $method.Value.authorizationScopes -or $method.Value.methodIntegration.type -ne 'AWS_PROXY') {
            throw "Unexpected REST proxy integration or Cognito authorization for $($method.Name) $path."
        }
        "$($method.Name) $path"
    }
}
if (!$live -or (Compare-Object ($expected | Sort-Object) ($live | Sort-Object))) { throw 'Deployed REST routes differ from the SAM template.' }
$preflight = Invoke-WebRequest -Uri "$api/api/session" -Method Options -UseBasicParsing -Headers @{
    Origin = $origin
    'Access-Control-Request-Method' = 'GET'
    'Access-Control-Request-Headers' = 'authorization,content-type'
}
function Get-InvoiceLedgerResponseHeader($Headers, [string]$Name) {
    if ($Headers.PSObject.Methods['GetValues']) {
        try { return ($Headers.GetValues($Name) -join ',') } catch { return '' }
    }
    return ($Headers[$Name] -join ',')
}

$preflightOrigin = Get-InvoiceLedgerResponseHeader $preflight.Headers 'Access-Control-Allow-Origin'
$preflightMethods = (Get-InvoiceLedgerResponseHeader $preflight.Headers 'Access-Control-Allow-Methods') -split '\s*,\s*'
$preflightHeaders = (Get-InvoiceLedgerResponseHeader $preflight.Headers 'Access-Control-Allow-Headers') -split '\s*,\s*'
if ($preflightOrigin -cne $origin -or $preflightMethods -notcontains 'GET' -or
    $preflightHeaders -notcontains 'Authorization' -or $preflightHeaders -notcontains 'Content-Type') {
    throw 'Session CORS preflight headers do not match the expected origin, method and request headers.'
}
try {
    Invoke-WebRequest -Uri "$api/api/session" -UseBasicParsing -Headers @{Origin = $origin} | Out-Null
    throw 'The anonymous session request was accepted.'
} catch {
    if ([int]$_.Exception.Response.StatusCode -notin 401,403) { throw }
    $headers = $_.Exception.Response.Headers
    if ((Get-InvoiceLedgerResponseHeader $headers 'Access-Control-Allow-Origin') -cne $origin -or
        (Get-InvoiceLedgerResponseHeader $headers 'Cache-Control') -ne 'no-store' -or
        (Get-InvoiceLedgerResponseHeader $headers 'X-Content-Type-Options') -ne 'nosniff') {
        throw 'Gateway CORS or security headers are missing on the auth error.'
    }
}
if ($env:INVOICE_LEDGER_SMOKE_ID_TOKEN) {
    $result = Invoke-RestMethod -Uri "$api/api/session" -Headers @{Authorization = $env:INVOICE_LEDGER_SMOKE_ID_TOKEN}
    if (!$result.owner) { throw 'The Cognito ID-token session response is missing the tenant subject.' }
}
if ($FrontendUploaded) {
    $shell = Invoke-WebRequest -Uri "$origin/" -UseBasicParsing
    if ($shell.StatusCode -ne 200 -or $shell.Content -notmatch 'InvoiceLedger') { throw 'InvoiceLedger frontend shell mismatch.' }
}
Write-Output "Verified $($live.Count) REST API routes, Cognito authorization, and CORS."
