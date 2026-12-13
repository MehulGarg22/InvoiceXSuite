[CmdletBinding()]
param(
 [Parameter(Mandatory)][string]$Profile,
 [Parameter(Mandatory)][ValidateSet('invoice','msme')][string]$Domain,
 [Parameter(Mandatory)][string]$ReviewedPlan,
 [Parameter(Mandatory)][string]$ArtifactBucket,
 [switch]$ExecuteApprovedPlan
)
$ErrorActionPreference='Stop'
if (!$ExecuteApprovedPlan) {throw 'Review the exact deployment plan and obtain explicit owner approval before preparing a cloud change set.'}
$plan=Get-Content -Raw -LiteralPath $ReviewedPlan | ConvertFrom-Json
if ($plan.OwnerApproved -ne $true -or $plan.Region -ne 'us-east-1' -or $plan.FreeAccountPlanVerified -ne $true) {throw 'An approved us-east-1 plan is required.'}
$root=Split-Path -Parent $PSScriptRoot
. (Join-Path $root 'scripts/invoice-ledger-aws.ps1')
Write-Output 'Checking Free account'
Assert-InvoiceLedgerFreeAccount $Profile
Write-Output 'Checking identity'
$identity=Invoke-InvoiceLedgerAws @('sts','get-caller-identity','--output','json') $Profile | ConvertFrom-Json
if ($identity.Account -ne $plan.AccountId -or $identity.Arn -match ':root$') {throw 'Use the reviewed non-root account.'}
if ($ArtifactBucket -ne $plan.ArtifactBucket) {throw 'Use the existing artifact bucket named in the reviewed plan.'}
if($ArtifactBucket -notmatch '^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$'){throw 'Use the reviewed S3 bucket name.'}
Write-Output 'Checking bucket region'
$location=Invoke-InvoiceLedgerAws @('s3api','get-bucket-location','--bucket',$ArtifactBucket,'--output','json') $Profile | ConvertFrom-Json
if($location.LocationConstraint -and $location.LocationConstraint -ne 'us-east-1'){throw 'The existing artifact bucket must be in us-east-1.'}
$pattern=if($Domain -eq 'invoice'){'invoice-ledger-*'}else{'msmepetitions-*'}
$stack=@($plan.Stacks | Where-Object Name -like $pattern)
if ($stack.Count -ne 1) {throw 'The reviewed plan must identify exactly one existing stack for this domain.'}
$tableNames=@($plan.Stacks.Resources | Where-Object ResourceType -eq 'AWS::DynamoDB::Table' | ForEach-Object PhysicalResourceId)
Write-Output 'Checking available backups'
foreach($table in $tableNames){
 $backup=@($plan.Backups | Where-Object TableName -eq $table)
 if($backup.Count -ne 1){throw 'Create and record an approved backup for each retained table before deployment.'}
 $state=Invoke-InvoiceLedgerAws @('dynamodb','describe-backup','--backup-arn',$backup[0].BackupArn,'--output','json') $Profile | ConvertFrom-Json
 if($state.BackupDescription.BackupDetails.BackupStatus -ne 'AVAILABLE' -or $state.BackupDescription.SourceTableDetails.TableName -ne $table){throw 'A retained-table backup is not available.'}
}
$file=if($Domain -eq 'invoice'){Join-Path $PSScriptRoot 'template.yaml'}else{Join-Path $PSScriptRoot 'msmepetitions-template.yaml'}
$hash=(Get-FileHash -LiteralPath $file -Algorithm SHA256).Hash.ToLowerInvariant()
if($hash -ne $plan.TemplateHashes.$Domain){throw 'The template differs from the reviewed plan.'}
if((Get-FileHash -LiteralPath (Join-Path $PSScriptRoot 'operations.json') -Algorithm SHA256).Hash.ToLowerInvariant() -ne $plan.ManifestSHA256){throw 'The operation manifest differs from the reviewed plan.'}
Write-Output 'Checking package hashes'
$selected=@($plan.Operations | Where-Object stack -eq $Domain)
$expected=@(Get-Content -Raw -LiteralPath (Join-Path $PSScriptRoot 'operations.json') | ConvertFrom-Json | Where-Object stack -eq $Domain)
if($selected.Count -ne $expected.Count){throw 'The plan must cover every operation in this stack.'}
foreach($operation in $selected){
 $source=Join-Path $PSScriptRoot $operation.folder
 if(!$operation.Files -or @($operation.Files).Count -lt 2){throw 'The reviewed plan must list every packaged file.'}
 $actual=@(Get-ChildItem -LiteralPath $source -Recurse -File)
 if($actual.Count -ne @($operation.Files).Count){throw 'The package contains unreviewed or missing files.'}
 foreach($entry in $operation.Files){
  $target=[IO.Path]::GetFullPath((Join-Path $source $entry.Path))
  if(!$target.StartsWith([IO.Path]::GetFullPath($source)+'\',[StringComparison]::OrdinalIgnoreCase)){throw 'Unexpected package path.'}
  if((Get-FileHash -LiteralPath $target -Algorithm SHA256).Hash.ToLowerInvariant() -ne $entry.SHA256){throw 'A packaged file differs from the reviewed plan.'}
 }
}
$parameters=@{}
foreach($parameter in $stack[0].Parameters){$parameters[$parameter.ParameterKey]=$parameter.ParameterValue}
if($Domain -eq 'msme'){$parameters.CloudFrontOrigin=$plan.CloudFrontOrigin}
$overrides=@($parameters.GetEnumerator() | ForEach-Object { $_.Key+'='+$_.Value })
Write-Output 'Validating SAM'
& sam validate --lint --region us-east-1 --template-file $file
if($LASTEXITCODE){throw 'SAM validation failed.'}
$arguments=@('deploy','--template-file',$file,'--stack-name',$stack[0].Name,'--profile',$Profile,'--region','us-east-1','--s3-bucket',$ArtifactBucket,'--s3-prefix',$stack[0].Name,'--capabilities','CAPABILITY_NAMED_IAM','--no-execute-changeset','--no-confirm-changeset','--no-fail-on-empty-changeset','--parameter-overrides')+$overrides
Write-Output 'Preparing change set'
& sam @arguments
if($LASTEXITCODE){throw 'Could not prepare the approved change set.'}
$sets=Invoke-InvoiceLedgerAws @('cloudformation','list-change-sets','--stack-name',$stack[0].Name,'--output','json') $Profile | ConvertFrom-Json
$latest=$sets.Summaries | Sort-Object CreationTime -Descending | Select-Object -First 1
$private=Join-Path $root '.invoice-ledger-artifacts/cloud-cutover/processed'
New-Item -ItemType Directory -Force -Path $private | Out-Null
$processed=Join-Path $private ($Domain+'.json')
Invoke-InvoiceLedgerAws @('cloudformation','get-template','--change-set-name',$latest.ChangeSetId,'--template-stage','Processed','--output','json') $Profile | Set-Content -LiteralPath $processed
& node (Join-Path $PSScriptRoot 'verify-api-template.mjs') $processed $Domain
if($LASTEXITCODE){throw 'The prepared API failed processed-template checks. Do not execute this change set.'}
Write-Output 'Change set prepared without execution. Inspect its resources and preserved storage before executing the reviewed cutover.'
