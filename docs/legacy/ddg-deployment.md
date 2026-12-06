# AWS deployment and independent recovery

## Account preparation

Deployment requires an authorized temporary non-root identity, an active AWS Free account plan, available credits, an unexpired account and eligible services in ap-south-1. The deploy script checks identity and Free plan state, validates the template and requests CloudFormation change-set confirmation. Obtain deployment approval before running it. Keep credentials in the AWS profile.

```powershell
aws login --profile ddg --region ap-south-1
aws freetier get-account-plan-state --profile ddg --region us-east-1
```

## Package and initialize

1. Run scripts/ddg-build-lambda.ps1. It downloads pinned CPython 3.13 Linux x86-64 wheels and emits a common layer plus nine function ZIPs in .ddg-artifacts. The SAM template packages the extracted layer and local handler folders. Run scripts/ddg-verify-lambda.py to check source bytes, CRCs, native ELF architecture, required extensions and aggregate size.
2. With deployment approval, run scripts/ddg-deploy.ps1 with the target profile and -ApprovedFreeAccount. Inspect the change set. Retained S3, DynamoDB and Cognito resources require special care when updating an existing account.
3. Create the single administrator in the selected Cognito pool through its private admin workflow. Set a fresh password and obtain the user's sub. Update DDGOwnerSub through the deployment parameters. Keep passwords and invitation details private.
4. Use scripts/ddg-upload-frontend.ps1 -Profile ddg -ConfigureOnly. This reads stack outputs and writes ignored frontend/.env.production.local with REACT_APP_USER_POOL_ID, REACT_APP_CLIENT_ID and REACT_APP_BASE_URL.
5. The owner runs npm.cmd run build manually in frontend. Then publish with scripts/ddg-upload-frontend.ps1 -Profile ddg -ApprovedFreeAccount after approval and renewed plan checks. The script checks compiled settings, uploads frontend/build, and invalidates CloudFront. CRA hashes live under static/. The index and PDF worker use revalidation.
6. Run scripts/ddg-smoke.ps1 -Profile ddg -FrontendUploaded. -ProbeLambda additionally invokes the functions, which requires approval for cloud runtime activity. Complete signed-in acceptance for forms, imports, templates, archived file bytes, revisions and backup restore.

The frontend settings are compiled into the static assets. Generate settings before each production build for a different account.

## Existing Cognito identity

Supply all four ExternalCognito parameters together. The public app client must support ALLOW_USER_SRP_AUTH and ALLOW_REFRESH_TOKEN_AUTH with no client secret. An existing external client needs these settings configured by its owner. Use the new sign-in subject for ExternalCognitoOwnerSub while retaining the current OwnerSub as the storage identifier. API Gateway verifies issuer and client audience, and each Lambda checks access token type, expiration, client and the designated subject. Standard SRP tokens are accepted. The stack-created client supports these flows automatically.

## Preserve and recover independently

Commit the tested source and lockfiles, then run scripts/ddg-release.ps1 -Destination <owner-controlled-folder>. The script requires a clean checkout, archives source and all ten verified Linux ZIPs, and writes SHA-256 checksums. Keep a second copy in an independent owner-controlled location. -IncludeCompiledFrontend includes frontend/build, which contains public account-specific configuration. Keep that optional compiled archive private and regenerate it for a new account. Personal data backups belong in a separate private location.

For a new account, verify the release hashes, restore the source and extract the common-layer ZIP into .ddg-artifacts/layer. Domain source folders are already included. Authenticate to the target account, verify its Free plan and service eligibility, and deploy with a fresh suffix and owner. Initialize an empty Cognito owner and generate the new frontend settings before the manual build. Optional backup restore moves personal records. Source-account access is unnecessary.

The conversion has been verified locally. Cloud cutover, Linux runtime cold-start verification and second-account deployment require their own authorized acceptance.

## Teardown

Verify a release and personal backup first. scripts/ddg-teardown.ps1 requires the exact stack name. The data bucket, table and user pool have retention protections. Delete retained resources only after explicit authorization and backup verification.
