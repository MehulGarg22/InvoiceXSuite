param(
    [Parameter(Mandatory)][string]$Profile,
    [ValidatePattern('^msmepetitions-[a-z0-9-]{1,100}$')][string]$Stack = 'msmepetitions-stack',
    [ValidatePattern('^[a-z0-9]{3,10}$')][string]$Suffix = 'app',
    [Parameter(Mandatory)][ValidatePattern('^us-east-1_[A-Za-z0-9]+$')][string]$ExternalCognitoPoolId,
    [Parameter(Mandatory)][ValidatePattern('^[a-z0-9]{8,128}$')][string]$ExternalCognitoClientId,
    [string]$ArtifactBucket, [switch]$ResolveS3,
    [ValidatePattern('^https://[a-zA-Z0-9.-]+(:[0-9]+)?$')][string]$FrontendOrigin = 'https://mybillers.netlify.app',
    [switch]$ApprovedFreeAccount, [switch]$PreviewChangeset
)
$ErrorActionPreference = 'Stop'
if (!$ApprovedFreeAccount) { throw 'Explicit owner approval and Free-plan verification are required.' }
if ([bool]$ArtifactBucket -eq [bool]$ResolveS3) { throw 'Supply exactly one of ArtifactBucket or ResolveS3.' }
. (Join-Path $PSScriptRoot 'invoice-ledger-aws.ps1')
. (Join-Path $PSScriptRoot 'invoice-ledger-python.ps1')
Assert-InvoiceLedgerFreeAccount $Profile
$root = Split-Path -Parent $PSScriptRoot
& (Get-InvoiceLedgerPython) (Join-Path $PSScriptRoot 'msmepetitions-verify-lambda.py')
if ($LASTEXITCODE) { throw 'Artifact verification failed.' }
if ($ArtifactBucket) {
    $location = Invoke-InvoiceLedgerAws @('s3api','get-bucket-location','--bucket',$ArtifactBucket,'--output','json') $Profile | ConvertFrom-Json
    if ($location.LocationConstraint -and $location.LocationConstraint -ne 'us-east-1') { throw 'Artifact bucket must be in us-east-1.' }
}
$template = Join-Path $root 'infrastructure/msmepetitions-template.yaml'
$env:SAM_CLI_TELEMETRY = '0'
& sam validate --lint --template-file $template --region us-east-1
if ($LASTEXITCODE) { throw 'SAM validation failed.' }
$argsList = @('deploy','--template-file',$template,'--stack-name',$Stack,'--profile',$Profile,'--region','us-east-1',
    '--capabilities','CAPABILITY_NAMED_IAM','--no-fail-on-empty-changeset','--s3-prefix',$Stack,
    '--parameter-overrides',"Suffix=$Suffix","ExternalCognitoPoolId=$ExternalCognitoPoolId","ExternalCognitoClientId=$ExternalCognitoClientId","FrontendOrigin=$FrontendOrigin")
if ($ArtifactBucket) { $argsList += @('--s3-bucket',$ArtifactBucket) } else { $argsList += '--resolve-s3' }
if ($PreviewChangeset) { $argsList += @('--no-execute-changeset','--no-confirm-changeset') } else { $argsList += '--confirm-changeset' }
& sam @argsList
if ($LASTEXITCODE) { throw 'MSME Petitions and Recovery deployment failed.' }
