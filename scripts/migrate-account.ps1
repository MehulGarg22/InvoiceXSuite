param(
    [Parameter(Mandatory)][string]$Profile,
    [ValidatePattern('^[a-z0-9]{3,10}$')][string]$Suffix = 'app',
    [string]$ExternalCognitoPoolId, [string]$ExternalCognitoClientId,
    [switch]$CreateUserPool, [switch]$EnableSelfSignup,
    [string]$ArtifactBucket, [switch]$ResolveS3,
    [ValidatePattern('^https://[a-z0-9-]+\.netlify\.app$')][string]$FrontendOrigin = 'https://mybillers.netlify.app',
    [Parameter(Mandatory)][ValidatePattern('^[^\s@]+@[^\s@]+\.[^\s@]+$')][string]$GmailAccount,
    [switch]$Execute, [switch]$ApprovedFreeAccount, [string]$Wheelhouse
)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
foreach ($command in @('aws','sam')) { if (!(Get-Command $command -ErrorAction SilentlyContinue)) { throw "Install $command first." } }
if ([bool]$ArtifactBucket -eq [bool]$ResolveS3) { throw 'Supply exactly one of ArtifactBucket or ResolveS3.' }
if ($ArtifactBucket -and $ArtifactBucket -notmatch '^invoice-ledger-[a-z0-9-]{3,48}$') { throw 'Use an invoice-ledger-* artifact bucket shared by the two stacks.' }
if (!$CreateUserPool -and ($ExternalCognitoPoolId -notmatch '^us-east-1_[A-Za-z0-9]+$' -or $ExternalCognitoClientId -notmatch '^[a-z0-9]{8,128}$')) { throw 'Supply a target pool and public app client, or CreateUserPool.' }
if ($CreateUserPool -and ($ExternalCognitoPoolId -or $ExternalCognitoClientId)) { throw 'Choose existing Cognito or new Cognito, not both.' }
$invoiceStack = "invoice-ledger-$Suffix"
$caseStack = "msmepetitions-$Suffix"
Write-Output "Plan: build Linux artifacts, deploy $invoiceStack and $caseStack in us-east-1, include Petitions + Recovery, print Netlify settings, run read-only smoke checks. Source account is never deleted."
if (!$Execute) { Write-Output 'No AWS calls or mutations performed. Review the runbook, obtain owner approval, then add Execute and ApprovedFreeAccount.'; return }
if (!$ApprovedFreeAccount) { throw 'Explicit owner approval is required before migration.' }
. (Join-Path $PSScriptRoot 'invoice-ledger-aws.ps1')
. (Join-Path $PSScriptRoot 'invoice-ledger-python.ps1')
Assert-InvoiceLedgerFreeAccount $Profile
if ($ArtifactBucket) {
    $location = Invoke-InvoiceLedgerAws @('s3api','get-bucket-location','--bucket',$ArtifactBucket,'--output','json') $Profile | ConvertFrom-Json
    if ($location.LocationConstraint -and $location.LocationConstraint -ne 'us-east-1') { throw 'Artifact bucket must be in us-east-1.' }
}
& (Join-Path $PSScriptRoot 'msmepetitions-build-lambda.ps1') -Wheelhouse $Wheelhouse
if ($LASTEXITCODE) { throw 'Build failed.' }
foreach ($template in @('template.yaml','msmepetitions-template.yaml')) {
    & sam validate --lint --template-file (Join-Path $root "infrastructure/$template") --region us-east-1
    if ($LASTEXITCODE) { throw "Validation failed: $template" }
}
# Cognito creation is opt-in and occurs only after local builds and explicit approval.
if ($CreateUserPool) {
    Assert-InvoiceLedgerFreeAccount $Profile
    $adminOnly = if ($EnableSelfSignup) { 'false' } else { 'true' }
    $created = Invoke-InvoiceLedgerAws @('cognito-idp','create-user-pool','--pool-name',"invoice-ledger-pool-$Suffix",
        '--auto-verified-attributes','email','--username-attributes','email','--username-configuration','CaseSensitive=false',
        '--admin-create-user-config',"AllowAdminCreateUserOnly=$adminOnly",'--output','json') $Profile | ConvertFrom-Json
    $ExternalCognitoPoolId = $created.UserPool.Id
    $createdClient = Invoke-InvoiceLedgerAws @('cognito-idp','create-user-pool-client','--user-pool-id',$ExternalCognitoPoolId,
        '--client-name',"invoice-ledger-browser-$Suffix",'--no-generate-secret','--explicit-auth-flows','ALLOW_USER_SRP_AUTH','ALLOW_REFRESH_TOKEN_AUTH',
        '--prevent-user-existence-errors','ENABLED','--output','json') $Profile | ConvertFrom-Json
    $ExternalCognitoClientId = $createdClient.UserPoolClient.ClientId
}
$pool = Invoke-InvoiceLedgerAws @('cognito-idp','describe-user-pool','--user-pool-id',$ExternalCognitoPoolId,'--output','json') $Profile | ConvertFrom-Json
$identity = Invoke-InvoiceLedgerAws @('sts','get-caller-identity','--output','json') $Profile | ConvertFrom-Json
if ($pool.UserPool.Arn -notlike "arn:aws:cognito-idp:us-east-1:$($identity.Account):userpool/*") { throw 'Target pool must belong to the verified target account.' }
$client = Invoke-InvoiceLedgerAws @('cognito-idp','describe-user-pool-client','--user-pool-id',$ExternalCognitoPoolId,'--client-id',$ExternalCognitoClientId,'--output','json') $Profile | ConvertFrom-Json
if ($client.UserPoolClient.ClientSecret -or 'ALLOW_USER_SRP_AUTH' -notin $client.UserPoolClient.ExplicitAuthFlows -or 'ALLOW_REFRESH_TOKEN_AUTH' -notin $client.UserPoolClient.ExplicitAuthFlows) { throw 'Use a public Cognito browser client supporting USER_SRP_AUTH.' }
Assert-InvoiceLedgerFreeAccount $Profile
$samArgs = @('deploy','--template-file',(Join-Path $root 'infrastructure/template.yaml'),'--stack-name',$invoiceStack,'--profile',$Profile,
    '--region','us-east-1','--capabilities','CAPABILITY_NAMED_IAM','--confirm-changeset','--no-fail-on-empty-changeset','--s3-prefix',$invoiceStack,
    '--parameter-overrides',"InvoiceLedgerSuffix=$Suffix","ExternalCognitoPoolId=$ExternalCognitoPoolId","ExternalCognitoClientId=$ExternalCognitoClientId","InvoiceLedgerNetlifyOrigin=$FrontendOrigin")
if ($ArtifactBucket) { $samArgs += @('--s3-bucket',$ArtifactBucket) } else { $samArgs += '--resolve-s3' }
& sam @samArgs
if ($LASTEXITCODE) { throw 'InvoiceLedger target deployment failed. Source account is untouched; review the target stack before retrying.' }
& (Join-Path $PSScriptRoot 'msmepetitions-deploy.ps1') -Profile $Profile -Stack $caseStack -Suffix $Suffix -ExternalCognitoPoolId $ExternalCognitoPoolId -ExternalCognitoClientId $ExternalCognitoClientId -ArtifactBucket $ArtifactBucket -ResolveS3:$ResolveS3 -FrontendOrigin $FrontendOrigin -ApprovedFreeAccount
if ($LASTEXITCODE) { throw 'MSME Petitions / Recovery target deployment failed.' }
$invoice = Get-InvoiceLedgerOutputs $invoiceStack $Profile
$case = Invoke-InvoiceLedgerAws @('cloudformation','describe-stacks','--stack-name',$caseStack,'--output','json') $Profile | ConvertFrom-Json
$caseUrl = ($case.Stacks[0].Outputs | Where-Object OutputKey -eq 'MsmepetitionsApiUrl').OutputValue
Write-Output @"
Paste these values into the target Netlify site (keep this output private):
REACT_APP_USER_POOL_ID=$ExternalCognitoPoolId
REACT_APP_CLIENT_ID=$ExternalCognitoClientId
REACT_APP_BASE_URL=$($invoice.InvoiceLedgerApiUrl)
REACT_APP_MSME_PETITIONS_BASE_URL=$caseUrl
REACT_APP_GMAIL_ACCOUNT=$GmailAccount
"@
& (Join-Path $PSScriptRoot 'invoice-ledger-smoke.ps1') -Profile $Profile -Stack $invoiceStack
& (Join-Path $PSScriptRoot 'msmepetitions-smoke.ps1') -Profile $Profile -Stack $caseStack -FrontendOrigin $FrontendOrigin
Write-Output 'Infrastructure is ready. The owner builds/publishes the frontend, verifies email/sign-in, then restores the three ZIPs as documented. No data was copied automatically.'
