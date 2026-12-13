[CmdletBinding()]
param(
  [string]$Profile,
  [string]$ReviewedPlan,
  [Parameter(Mandatory)][ValidatePattern('^(invoice-ledger-table|msmepetitions-table|msmepetitions-recovery-table)-[a-z0-9-]+$')][string]$Table,
  [Parameter(Mandatory)][string]$InputFile,
  [switch]$ExecuteApprovedPlan
)
$ErrorActionPreference = 'Stop'
# Input is a JSON array of low-level DynamoDB items with PK.S, SK.S and data.S.
$items = @(Get-Content -Raw -LiteralPath $InputFile | ConvertFrom-Json)
if (!$items.Count -or $items.Count -gt 100) { throw 'An atomic import requires between 1 and 100 distinct records.' }
$keys = [Collections.Generic.HashSet[string]]::new()
$actions = foreach ($item in $items) {
  if ($item.PK.S -cnotmatch '^USER#[A-Za-z0-9_-]{1,128}$' -or !$item.SK.S -or $item.SK.S.Length -gt 260 -or !$item.data.S) { throw 'Input must contain the preserved owner partition, record key and JSON data envelope.' }
  $decoded = $item.data.S | ConvertFrom-Json
  if ([Text.Encoding]::UTF8.GetByteCount($item.data.S) -gt 320KB) { throw 'A record exceeds the 320 KiB storage limit.' }
  if ($decoded -isnot [pscustomobject]) { throw 'Each data envelope must contain a JSON object.' }
  if (!$keys.Add($item.PK.S + '|' + $item.SK.S)) { throw 'Duplicate record key.' }
  @{ Put = @{ TableName = $Table; Item = $item; ConditionExpression = 'attribute_not_exists(SK)' } }
}
$payload = @{ TransactItems = @($actions) } | ConvertTo-Json -Depth 100 -Compress
if ([Text.Encoding]::UTF8.GetByteCount($payload) -gt (4MB - 128KB)) { throw 'Import exceeds the atomic transaction size limit.' }
if (!$ExecuteApprovedPlan) { Write-Output ('Validated ' + $items.Count + ' records. No cloud changes made. Review the exact destination, data and account plan before approving the import.'); return }
if (!$Profile -or !$ReviewedPlan) { throw 'Supply the reviewed profile and approved plan before importing.' }
$plan = Get-Content -Raw -LiteralPath $ReviewedPlan | ConvertFrom-Json
if ($plan.Region -ne 'us-east-1' -or $plan.FreeAccountPlanVerified -ne $true -or $null -eq $plan.RemainingCredits -or [decimal]$plan.RemainingCredits -lt 0 -or $plan.OwnerApproved -ne $true) { throw 'The reviewed plan must record us-east-1, verified Free account plan, remaining credits and explicit owner approval.' }
$identityText = & aws sts get-caller-identity --profile $Profile --region us-east-1 --output json
if ($LASTEXITCODE) { throw 'Identity verification failed.' }
$identity = $identityText | ConvertFrom-Json
if ($identity.Account -ne $plan.AccountId -or $identity.Arn -match ':root$') { throw 'Use the reviewed non-root account identity.' }
. (Join-Path (Split-Path -Parent $PSScriptRoot) 'scripts/invoice-ledger-aws.ps1')
Assert-InvoiceLedgerFreeAccount $Profile
if ($Table -notin $plan.ApprovedImportTables) { throw 'The reviewed plan does not authorize data import into this table.' }
$destination = Join-Path (Split-Path -Parent $PSScriptRoot) '.invoice-ledger-artifacts/imports'
New-Item -ItemType Directory -Force -Path $destination | Out-Null
$file = Join-Path $destination ([guid]::NewGuid().ToString('N') + '.json')
[IO.File]::WriteAllText($file, $payload, [Text.UTF8Encoding]::new($false))
# Conditional creates prevent overwriting any existing cloud records.
& aws dynamodb transact-write-items --profile $Profile --region us-east-1 --cli-input-json ('file://' + $file)
if ($LASTEXITCODE) { throw 'Atomic import failed. Existing records were not overwritten.' }
Write-Output 'Atomic import completed.'
