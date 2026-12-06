# Deploy InvoiceLedger

Deployment and publication require explicit owner approval and verification of the AWS Free account, service eligibility, and available credits. Use the intended AWS profile and `us-east-1`. Keep all live identifiers in local configuration.

## Prepare

1. Complete the [release checklist](invoice-ledger-checklist.md). Keep the ten verified Linux ZIPs and checksum output together.
2. Confirm that the existing CloudX Suite Cognito pool and its browser app client are in the intended account in `us-east-1`. The app client must support `USER_SRP_AUTH` and the intended account and MFA policies.
3. Supply an existing private `invoice-ledger-*` SAM artifact bucket in `us-east-1`. Set the profile, suffix, stack, pool ID, client ID, and bucket as private session variables.

## After approval

Use PowerShell from the project root. The deployment script verifies the active Free plan and artifacts and prompts for confirmation of the SAM change set.

```powershell
./scripts/invoice-ledger-deploy.ps1 -Profile $InvoiceLedgerProfile -Stack $InvoiceLedgerStack -Suffix $InvoiceLedgerSuffix `
  -ExternalCognitoPoolId $InvoiceLedgerPool -ExternalCognitoClientId $InvoiceLedgerClient `
  -ArtifactBucket $InvoiceLedgerArtifacts -ApprovedFreeAccount
./scripts/invoice-ledger-upload-frontend.ps1 -Profile $InvoiceLedgerProfile -Stack $InvoiceLedgerStack -ConfigureOnly
```

The owner then runs `npm run build` manually from `frontend`. The configure-only step writes local CRA production settings from the actual stack outputs before the build. After reviewing the generated output, publish it and run the deployed checks.

```powershell
./scripts/invoice-ledger-upload-frontend.ps1 -Profile $InvoiceLedgerProfile -Stack $InvoiceLedgerStack -ApprovedFreeAccount
./scripts/invoice-ledger-smoke.ps1 -Profile $InvoiceLedgerProfile -Stack $InvoiceLedgerStack -FrontendUploaded
```

Verify an authorized sign-in with the ID token, exercise two tenant accounts, and test signed storage operations from the deployed CloudFront origin. Use synthetic documents. Keep private backup ZIPs and Cognito tokens out of release artifacts.
