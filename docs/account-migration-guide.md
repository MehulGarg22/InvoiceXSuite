# Deploy NyayDesk into a new AWS account

This guide uses the current 62-operation Node.js 24 backend. It does not depend on retired Python handlers, layers, a local server, or historical account IDs.

## AWS eligibility

The AWS Free Plan is available once to eligible new customers. A new account does not renew Free Plan eligibility or credits. The existing deployment preflight checks the actual account plan, status, expiration and remaining credits before cloud changes. AWS access ends at the earlier of plan expiry and credit exhaustion. Export and verify backups while the source account remains accessible. See the [AWS Free Tier terms](https://aws.amazon.com/free/terms/) and [Free Tier FAQs](https://aws.amazon.com/free/free-tier-faqs/).

## Preserve the source account

Download and privately verify the Bills, Petition and Recovery ZIP backups through their respective backup screens. Restore trashed bills first if they must be included in the active-record backup. Keep browser-local client settings separately. In Envelope Labels, use **Manage drafts → Download envelope backup** before changing accounts, browser profiles or app origins. Keep the archive private. The Bills, Petition and Recovery backups do not include these browser-local drafts. Do not delete the source account, tables, buckets or Cognito users.

Use the restore screens to check each archive against the current validators before relying on it. Invoice metadata restore is atomic within DynamoDB transaction limits; register archives may require multiple batches. Test the complete restore in the target account and compare counts, amounts, file hashes and user isolation before retiring the source.

## Prepare the target

1. Use a private AWS CLI profile for the new account. Verify the expected non-root identity, us-east-1, an ACTIVE FREE plan, positive credits and expiration. Obtain explicit approval of the exact new-resource plan.
2. Create or select the approved target Cognito user pool and public app client in us-east-1. The client must have no client secret and support USER_SRP_AUTH and refresh tokens. Configure verified email/sign-up and any required MFA for the existing authentication UI. Existing users/passwords are not migrated by deploying these templates.
3. Create or select the approved private deployment-artifact S3 bucket in us-east-1. Record its ownership, region and policies. This is separate from the application data/frontend buckets created by the main template.
4. Install the pinned backend/frontend dependencies from the lockfiles. Keep exactly one ignored frontend/.env; never commit private account configuration or backups.

## Package and inspect

From the checkout root:

```powershell
Set-Location backend
npm.cmd ci
node package-handlers.mjs
node generate-templates.mjs
npm.cmd test
sam validate --lint --region us-east-1 --template-file template.yaml
sam validate --lint --region us-east-1 --template-file msmepetitions-template.yaml
Set-Location ..
```

The generator preserves existing storage identities during updates and uses AWS::AccountId for account-specific names. Every operation is self-contained; import operations require their bundled PDF parser, standard fonts and attribution files. Keep all generated operation folders.

## Create the two stacks after approval

Prepare the main stack using backend/template.yaml, the reviewed artifact bucket, target Cognito identifiers and the approved frontend origin. Use the existing suffix parameter consistently.

```powershell
sam deploy --template-file backend/template.yaml --stack-name invoice-ledger-stack --profile TARGET_PROFILE --region us-east-1 --s3-bucket REVIEWED_ARTIFACT_BUCKET --capabilities CAPABILITY_NAMED_IAM --no-execute-changeset --parameter-overrides ExternalCognitoPoolId=TARGET_POOL ExternalCognitoClientId=TARGET_CLIENT InvoiceLedgerSuffix=app InvoiceLedgerNetlifyOrigin=https://YOUR_SITE.netlify.app
```

Review the change set and its processed template before executing. Export the processed template through cloudformation get-template --template-stage Processed and run:

```powershell
node backend/verify-api-template.mjs PRIVATE_PROCESSED_JSON invoice
```

After main-stack creation succeeds, obtain InvoiceLedgerFrontendUrl from its outputs. Prepare backend/msmepetitions-template.yaml with ExternalCognitoPoolId, ExternalCognitoClientId, Suffix=app, FrontendOrigin and CloudFrontOrigin set to those approved target values. Apply the same no-execute review and processed-template guard with domain msme before execution.

backend/deploy-stack.ps1 is intentionally for approved updates to existing reviewed stacks with verified backups; it is not a new-account bootstrap command.

## Configure, verify and restore

- Populate the single ignored frontend/.env with target public Cognito identifiers, both API URLs and every operation path in backend/routes.json. scripts/invoice-ledger-upload-frontend.ps1 -ConfigureOnly can update main-stack values while retaining the operation variables; set the MSME base URL from its outputs.
- Keep Trash, profile and column-label flags off until the target routes pass verification. Check every approved origin's public preflights, unauthorized responses, valid signed-in session, signed S3 files, exact money, optimistic versions, Trash recovery, optional headings and profile images.
- The owner runs the production frontend build and publication. netlify.toml supports Netlify; scripts/invoice-ledger-upload-frontend.ps1 supports approved S3/CloudFront publication of owner-built files.
- Sign in as the intended target user, then restore through the application so ownership derives from the target Cognito subject. Verify totals, documents, originals, exports, assets, revisions, hearings, credited/excluded payments and private fee fields. Test a second user for isolation. In Envelope Labels, open **Manage drafts**, choose **Restore envelope backup** and confirm the draft count after signing in to the target workspace. The archive includes address approvals, source files, sender details and label layouts. Restoration adds missing drafts by ID and keeps existing drafts and the target default sender. Open a restored draft and verify that the reviewed recipients appear in the PDF preview.
- Enable the three verified feature flags in local and hosting configuration, then restart local development or have the owner build/publish the production frontend.
- Retain the source account and private backups until acceptance. No source deletion, billing-plan change or automatic account migration is authorized by this guide.

## Necessary files

Keep infrastructure/*.yaml, their generated backend template copies, backend/src, all 62 operation packages, events, package/lock files, package-handlers.mjs, generate-templates.mjs, verify-api-template.mjs and the deployment/backup/smoke scripts. Keep active tests, frontend source, fonts, PDF worker preparation and distributed dependency attributions. They support current features and reproducible future deployments.
