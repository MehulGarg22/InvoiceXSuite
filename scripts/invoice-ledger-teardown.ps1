param(
    [Parameter(Mandatory)][string]$Profile,
    [string]$Stack = 'invoice-ledger-stack',
    [switch]$ApprovedTeardown
)
$ErrorActionPreference = 'Stop'
if (!($Stack -match '^invoice-ledger-')) { throw 'Use an invoice-ledger-* stack name.' }
if (!$ApprovedTeardown) { throw 'Explicit owner teardown approval is required.' }
. (Join-Path $PSScriptRoot 'invoice-ledger-aws.ps1')
$values = Get-InvoiceLedgerOutputs $Stack $Profile
$bucket = $values.InvoiceLedgerFrontendBucketName
if ($bucket -cnotmatch '^invoice-ledger-frontend-[0-9]{12}-us-east-1-[a-z0-9]{3,10}$') { throw 'Unexpected frontend bucket name.' }
$typed = Read-Host "Type $Stack to remove the stack and its frontend objects"
if ($typed -cne $Stack) { throw 'Teardown cancelled.' }
Invoke-InvoiceLedgerAws @('s3', 'rm', "s3://$bucket", '--recursive', '--only-show-errors') $Profile
Invoke-InvoiceLedgerAws @('cloudformation', 'delete-stack', '--stack-name', $Stack) $Profile
Invoke-InvoiceLedgerAws @('cloudformation', 'wait', 'stack-delete-complete', '--stack-name', $Stack) $Profile
Write-Output 'CloudFormation retains the data bucket and DynamoDB table. CloudX Suite owns the external Cognito pool.'
