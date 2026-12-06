function Assert-InvoiceLedgerStackName([string]$Stack) {
    if ($Stack -cnotmatch '^invoice-ledger-[a-z0-9-]{1,100}$') { throw 'Use an invoice-ledger-* stack name.' }
}

function Invoke-InvoiceLedgerAws {
    param([string[]]$Arguments, [string]$Profile)
    $result = & aws @Arguments --profile $Profile --region us-east-1 --no-cli-pager
    if ($LASTEXITCODE) { throw "AWS CLI command failed: $($Arguments[0..1] -join ' ')." }
    return $result
}

function Get-InvoiceLedgerOutputs([string]$Stack, [string]$Profile) {
    Assert-InvoiceLedgerStackName $Stack
    $response = Invoke-InvoiceLedgerAws @('cloudformation', 'describe-stacks', '--stack-name', $Stack, '--output', 'json') $Profile | ConvertFrom-Json
    if (!$response.Stacks -or $response.Stacks[0].StackName -cne $Stack) { throw 'Unexpected stack identity.' }
    $values = @{}
    foreach ($item in $response.Stacks[0].Outputs) { $values[$item.OutputKey] = $item.OutputValue }
    return $values
}

function Assert-InvoiceLedgerFreeAccount([string]$Profile) {
    $identity = Invoke-InvoiceLedgerAws @('sts', 'get-caller-identity', '--output', 'json') $Profile | ConvertFrom-Json
    if (!$identity.Arn -or $identity.Arn -like '*:root') { throw 'An authenticated non-root AWS identity is required.' }
    $plan = Invoke-InvoiceLedgerAws @('freetier', 'get-account-plan-state', '--output', 'json') $Profile | ConvertFrom-Json
    $rawExpiry = $plan.accountPlanExpirationDate
    $expiry = if ($rawExpiry -is [DateTimeOffset] -or $rawExpiry -is [DateTime]) {
        [DateTimeOffset]$rawExpiry
    } elseif ($rawExpiry) {
        [DateTimeOffset]::Parse($rawExpiry, [Globalization.CultureInfo]::InvariantCulture)
    }
    if ($plan.accountPlanType -ne 'FREE' -or $plan.accountPlanStatus -ne 'ACTIVE' -or
        [decimal]$plan.accountPlanRemainingCredits.amount -le 0 -or !$expiry -or
        $expiry -le [DateTimeOffset]::UtcNow) {
        throw 'An active Free account with remaining credits and an unexpired plan is required.'
    }
}
