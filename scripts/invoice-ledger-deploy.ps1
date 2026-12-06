param(
    [Parameter(Mandatory)][string]$Profile,
    [string]$Stack = 'invoice-ledger-stack',
    [ValidatePattern('^[a-z0-9]{3,10}$')][string]$Suffix = 'app',
    [Parameter(Mandatory)][ValidatePattern('^us-east-1_[A-Za-z0-9]+$')][string]$ExternalCognitoPoolId,
    [Parameter(Mandatory)][ValidatePattern('^[a-z0-9]{8,128}$')][string]$ExternalCognitoClientId,
    [Parameter(Mandatory)][ValidatePattern('^invoice-ledger-[a-z0-9-]{3,48}$')][string]$ArtifactBucket,
    [switch]$ApprovedFreeAccount,
    [switch]$PreviewChangeset
)
$ErrorActionPreference = 'Stop'
if (!($Stack -match '^invoice-ledger-')) { throw 'Use an invoice-ledger-* stack name.' }
if (!$ApprovedFreeAccount) { throw 'Owner deployment approval and Free-plan verification are required.' }
. (Join-Path $PSScriptRoot 'invoice-ledger-aws.ps1')
. (Join-Path $PSScriptRoot 'invoice-ledger-python.ps1')
Assert-InvoiceLedgerStackName $Stack
$root = Split-Path -Parent $PSScriptRoot
$template = Join-Path $root 'infrastructure/template.yaml'
$layer = Join-Path $root '.invoice-ledger-artifacts/layer/python/invoice_ledger_common/http_utils.py'
if (!(Test-Path -LiteralPath $layer)) { throw 'Build the verified layer with invoice-ledger-build-lambda.ps1 first.' }
& (Get-InvoiceLedgerPython) (Join-Path $PSScriptRoot 'invoice-ledger-verify-lambda.py')
if ($LASTEXITCODE) { throw 'Local artifact verification failed.' }
Assert-InvoiceLedgerFreeAccount $Profile
$bucketRegion = Invoke-InvoiceLedgerAws @('s3api', 'get-bucket-location', '--bucket', $ArtifactBucket, '--output', 'json') $Profile | ConvertFrom-Json
if ($bucketRegion.LocationConstraint -and $bucketRegion.LocationConstraint -ne 'us-east-1') {
    throw 'The existing invoice-ledger artifact bucket must be in us-east-1.'
}
$env:SAM_CLI_TELEMETRY = '0'
& sam validate --lint --template-file $template --region us-east-1
if ($LASTEXITCODE) { throw 'SAM lint failed.' }
$changeSetOptions = if ($PreviewChangeset) { @('--no-execute-changeset', '--no-confirm-changeset') } else { @('--confirm-changeset') }
$arguments = @(
    'deploy', '--template-file', $template, '--stack-name', $Stack, '--profile', $Profile, '--region', 'us-east-1',
    '--capabilities', 'CAPABILITY_NAMED_IAM', '--s3-bucket', $ArtifactBucket, '--s3-prefix', $Stack,
    '--no-fail-on-empty-changeset', '--tags', 'Project=invoice-ledger',
    '--parameter-overrides', "InvoiceLedgerSuffix=$Suffix", "ExternalCognitoPoolId=$ExternalCognitoPoolId",
    "ExternalCognitoClientId=$ExternalCognitoClientId"
)
$arguments += $changeSetOptions
& sam @arguments
if ($LASTEXITCODE) { throw 'InvoiceLedger deployment failed.' }
