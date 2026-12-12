## Migration status on 13 December 2026

Work from D:\project\NyayDesk\backend. This checkout is in transition. Only the session Lambda has moved to standalone Node.js 24 ESM. The other ten handlers still use Python and their existing contracts. Do not describe the full migration as complete.

The sole application environment file is ignored frontend/.env. npm start runs react-scripts start and calls Cognito, the two REST API stages and signed S3 URLs directly. No local API or storage proxy is part of this workflow. The frontend install helper only copies the PDF worker.

Use REACT_APP_UserPoolId, REACT_APP_ClientId, REACT_APP_BASE_URL, REACT_APP_MSME_PETITIONS_BASE_URL and INLINE_RUNTIME_CHUNK=false. Every REST operation has its own endpoint path variable. See backend/routes.json for the full method, path, variable and planned Lambda folder mapping. Profile routes in that manifest are proposed and have no deployed implementation yet.

Local SAM definitions allow localhost:3000, Netlify and the configured CloudFront origin. Pass CloudFrontOrigin to the MSME stack. Session OPTIONS is public and returns 204. GET uses verified Cognito ID-token claims, aud and sub. Gateway error responses include CORS headers. Browser behavior against AWS remains unverified until these changes are deployed with separate approval.

Existing logical IDs and storage resources are preserved. Never replace or import over existing tables and buckets during code migration. AWS mutations require verified Free account plan, credits, non-root identity, us-east-1 and explicit approval of the concrete deployment plan.

The remaining work includes the other standalone Node handlers, profile operations, domain service extraction, the responsive UI upgrade, operational scripts and full feature preservation checks. Do not remove Python source until its replacement preserves the existing data and concurrency contracts.

---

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
