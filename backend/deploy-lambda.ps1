[CmdletBinding()]
param(
  [Parameter(Mandatory)][string]$Profile,
  [Parameter(Mandatory)][string]$Stack,
  [Parameter(Mandatory)][string]$ReviewedPlan,
  [Parameter(Mandatory)][string]$Operation,
  [switch]$ExecuteApprovedPlan
)
$ErrorActionPreference = 'Stop'
if (!$ExecuteApprovedPlan) { throw 'This changes Lambda code. Review the plan, verify the Free account plan and remaining credits, then obtain explicit owner approval before using ExecuteApprovedPlan.' }
$plan = Get-Content -Raw -LiteralPath $ReviewedPlan | ConvertFrom-Json
if ($plan.Region -ne 'us-east-1' -or $plan.FreeAccountPlanVerified -ne $true -or $null -eq $plan.RemainingCredits -or [decimal]$plan.RemainingCredits -lt 0 -or $plan.OwnerApproved -ne $true) { throw 'The reviewed plan must record us-east-1, verified Free account plan, remaining credits and explicit owner approval.' }
$identityText = & aws sts get-caller-identity --profile $Profile --region us-east-1 --output json
if ($LASTEXITCODE) { throw 'Identity verification failed.' }
$identity = $identityText | ConvertFrom-Json
if ($identity.Account -ne $plan.AccountId -or $identity.Arn -match ':root$') { throw 'Use the reviewed non-root account identity.' }
. (Join-Path (Split-Path -Parent $PSScriptRoot) 'scripts/invoice-ledger-aws.ps1')
Assert-InvoiceLedgerFreeAccount $Profile
if ($Stack -notin $plan.Stacks.Name) { throw 'Stack is absent from the reviewed plan.' }
if((Get-FileHash -LiteralPath (Join-Path $PSScriptRoot 'operations.json') -Algorithm SHA256).Hash.ToLowerInvariant() -ne $plan.ManifestSHA256){throw 'The operation manifest differs from the reviewed plan.'}
$operationSpec = @(Get-Content -Raw -LiteralPath (Join-Path $PSScriptRoot 'operations.json') | ConvertFrom-Json) | Where-Object folder -eq $Operation
if (!$operationSpec) { throw 'Choose an operation from operations.json.' }
$function = & aws cloudformation describe-stack-resource --profile $Profile --region us-east-1 --stack-name $Stack --logical-resource-id $operationSpec.logicalId --query StackResourceDetail.PhysicalResourceId --output text
if ($LASTEXITCODE -or $function -notmatch '^[A-Za-z0-9_-]+$') { throw 'The operation does not exist in the reviewed stack. Deploy its reviewed SAM change set first.' }
$source = Join-Path $PSScriptRoot $Operation
$approved = @($plan.Operations | Where-Object folder -eq $Operation)
if ($approved.Count -ne 1 -or (Get-FileHash -LiteralPath (Join-Path $source 'index.mjs') -Algorithm SHA256).Hash.ToLowerInvariant() -ne $approved[0].SHA256) { throw 'The packaged operation differs from the reviewed plan.' }
$operation=$approved[0]
if(!$operation.Files -or @($operation.Files).Count -lt 2){throw 'The reviewed plan must list every packaged file.'}
 $actual=@(Get-ChildItem -LiteralPath $source -Recurse -File)
 if($actual.Count -ne @($operation.Files).Count){throw 'The package contains unreviewed or missing files.'}
 foreach($entry in $operation.Files){
  $target=[IO.Path]::GetFullPath((Join-Path $source $entry.Path))
  if(!$target.StartsWith([IO.Path]::GetFullPath($source)+'\',[StringComparison]::OrdinalIgnoreCase)){throw 'Unexpected package path.'}
  if((Get-FileHash -LiteralPath $target -Algorithm SHA256).Hash.ToLowerInvariant() -ne $entry.SHA256){throw 'A packaged file differs from the reviewed plan.'}
 }
if (($operationSpec.stack -eq 'invoice' -and $Stack -notlike 'invoice-ledger-*') -or ($operationSpec.stack -eq 'msme' -and $Stack -notlike 'msmepetitions-*')) {throw 'Choose the reviewed stack for this operation.'}
$artifacts = Join-Path (Split-Path -Parent $PSScriptRoot) '.invoice-ledger-artifacts/node'
New-Item -ItemType Directory -Force -Path $artifacts | Out-Null
$archive = Join-Path $artifacts ($Operation + '-' + [guid]::NewGuid().ToString('N') + '.zip')
Compress-Archive -Path (Join-Path $source '*') -DestinationPath $archive
& aws lambda update-function-code --profile $Profile --region us-east-1 --function-name $function --zip-file ('fileb://' + $archive) --query LastModified --output text
if ($LASTEXITCODE) { throw 'Lambda update failed.' }
