# Move InvoiceLedger and MSME Petitions to a new AWS account

Run this before the source account or its credits expire. Six months is a planning reminder, not a scheduled AWS operation. No recurring deployment, account deletion or automatic billing action is installed.

## Everyday backup: for the advocate

Open **MSME Petitions → Backup & restore → Download Backup File (ZIP)**. Keep the downloaded file somewhere private. To bring cases back, choose **Restore from Backup File**, select the file, check the case count and choose **Add missing cases only** or **Overwrite matching cases**. Confirm the account and select **Restore from Backup File**. Existing bills are handled separately in Documents.

The remaining sections are for the administrator or the AI assisting with an account move. Case build output stays inside the existing `.invoice-ledger-artifacts/msmepetitions/` directory; there is no new top-level project folder.

## Prepare a recoverable copy

1. In the source account, download **Documents → Backup & restore** ZIP. It contains invoices, immutable revisions, original files, exported PDFs, logos, signatures and stamps. Inspect the ZIP in the existing restore screen. The existing InvoiceLedger restore supports at most 99 metadata records / 2 MiB per archive; that limit is unchanged. If your invoice archive exceeds it, resolve that limitation before relying on an account move. Do not delete the old account.
2. Download **MSME Petitions → Backup & restore ZIP**. This archive contains `msmepetitions-backup.json` and a SHA-256 digest, up to 10,000 cases / 16 MiB expanded. It contains no owner/sub binding; the target API derives ownership from its verified Cognito ID token. Store both ZIPs privately, separately from source control. SHA-256 detects corruption; it is not encryption or a signature.
3. Keep the tested source checkout, lockfiles and Linux Lambda ZIPs. Browser-local client entries/deletions and the preferred default-profile ID are not cross-device settings. Named default profiles themselves are included in InvoiceLedger presets. Rebuild local client entries from restored invoices or save them again.

## Prerequisites and review

- Install AWS CLI, SAM CLI, PowerShell 7 and Python 3.13; install backend development dependencies. `aws sso login --profile $TargetProfile` if you use SSO. Use a non-root identity with the required target permissions.
- The target must be an active Free account with positive unexpired credits, in **us-east-1**. The scripts verify this immediately before mutation. Free credits do not guarantee every resource is free; review the SAM change sets.
- Use an existing public Cognito pool/client in the target account, with `ALLOW_USER_SRP_AUTH` and refresh-token support, or explicitly choose `-CreateUserPool`. `-EnableSelfSignup` is optional with a new pool. Existing users/passwords are not migrated. Create/verify a new user and retain the ZIPs so every owner can restore their own data into their new `sub`.
- Supply an existing private `invoice-ledger-*` artifact bucket in us-east-1, or choose `-ResolveS3` to let SAM create its managed artifact bucket after approval. All case application resources use the `msmepetitions-*` namespace. The InvoiceLedger template remains unchanged.
- Choose a Netlify HTTPS origin accepted by the existing InvoiceLedger template; the default is `https://mybillers.netlify.app`. Review the official Gmail account value. New Cognito pools use the service's password policy; account migration does not copy the old pool's policy or users.

## Plan, approve, execute

From the repository root, using private shell variables:

```powershell
./scripts/migrate-account.ps1 -Profile $TargetProfile -Suffix $TargetSuffix `
  -ExternalCognitoPoolId $TargetPool -ExternalCognitoClientId $TargetClient `
  -ResolveS3 -GmailAccount $OfficialGmail
```

The default command prints a plan and makes no AWS calls. After the owner reviews scope and grants explicit approval, repeat with `-Execute -ApprovedFreeAccount`. SAM still asks to confirm each change set. To provision new Cognito, replace the two external-ID arguments with `-CreateUserPool`, optionally `-EnableSelfSignup`. Any partial failure leaves the source account untouched; inspect target stacks and created Cognito resources before retrying. Existing successful target resources must be reused rather than blindly creating a second pool.

The script builds and verifies **both** Linux artifact sets, validates both templates, deploys both stacks and prints the five `REACT_APP_*` values for Netlify. It runs read-only infrastructure/anonymous-access smoke tests. For an authenticated case listing, privately supply an ID token to `msmepetitions-smoke.ps1 -IdToken $Token`; tokens must never enter source files or transcripts. It does not create test cases in production.

Update Netlify environment values and any manually maintained CSP `connect-src` to allow the target Cognito, both target API origins and presigned S3 endpoints. The owner runs the production frontend build and publishes it. Confirm sign-in, email verification, refresh and the new MSME route before restoring data. No script runs `npm run build`.

## Restore the two workspaces

1. Sign into the **new** account. Open **Documents → Backup & restore**, inspect the InvoiceLedger ZIP and restore it. Verify invoice counts, original bytes, archived PDFs, branding and default profile. Existing InvoiceLedger safeguards/limits remain in force.
2. Open **MSME Petitions → Backup & restore ZIP**, inspect the case ZIP, review the count and choose **merge** (insert missing IDs) or **replace** (overwrite matching IDs). Neither mode deletes unrelated target cases. Each batch is one conditional DynamoDB transaction, at most 100 distinct keys, 320 KiB/item, and below request/transaction size limits. A larger archive is multiple transactions, not a globally atomic restore. The progress/error message reports completed cases. Prefer merge when retrying a partially completed insertion; replace is intentionally overwriting.

Case IDs survive the move, but versions restart at 1 for new records and increment for overwritten target records. Source `createdAt` is retained. Ownership always comes from the authenticated target `sub`, never from uploaded metadata. In two target users, verify that one user's cases and backups are inaccessible to the other. Compare financial totals and representative hearing histories. Keep the source and backups until verification is complete. This runbook deliberately includes no source-stack/account deletion command.

## Local development

Use the existing loopback development server on port 8000 and CRA on port 3000 with its existing development flag. New case routes are composed separately at dispatch; `Workspace.routes` remains exactly 42 invoice routes. The local register is in-memory, so export a ZIP before restarting the server. Production requires `REACT_APP_MSME_PETITIONS_BASE_URL`; absence never silently routes case data to the invoice API.

## AI Migration Prompt

> Inspect AGENTS.md and docs/account-migration-guide.md. Prepare to move InvoiceLedger and MSME Petitions to my new AWS profile, which I will provide privately. Do not expose or commit live IDs, tokens, URLs or ZIPs. First verify the two private data backups and their supported restore limits, run local pytest, SAM lint, Linux artifact verification, typecheck and Jest, and show the exact target resources/change sets. Do not run a frontend build. Ask for explicit owner approval before any AWS mutation, then verify non-root identity, active Free plan, positive unexpired credits and us-east-1. Reuse existing target Cognito or create it only if I explicitly approve. Use scripts/migrate-account.ps1 to deploy both stacks, give me the five Netlify settings, run read-only smoke checks, and walk me through signing into the new user and restoring both ZIPs. Verify tenant isolation and data totals. Never delete the source account or stacks without a separate explicit request. Report any unsupported large InvoiceLedger archive before proceeding.

## Infrastructure reference

The case stack uses an on-demand DynamoDB table, Python 3.13 Lambda and a regional REST API, plus their required IAM role and short-retention logs. It adds no database servers, provisioned capacity, NAT gateway, WAF, proprietary libraries, or case-data S3 bucket. Artifact storage is private SAM deployment storage. Transaction permissions follow [AWS transaction IAM guidance](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/transaction-apis-iam.html). Free-plan eligibility and credits must be checked when the owner approves deployment; no live AWS checks or deployment were performed during implementation.
