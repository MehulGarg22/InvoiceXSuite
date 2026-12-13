Current release checkpoint: Cloud cutover completed on 13 December 2026. Both existing stacks are UPDATE_COMPLETE: 48 invoice and 14 MSME Node.js 24 operations, no shared layers. All three table backups remain available. TTL on expiresAt is ENABLED. Invoice live checks passed 16 trusted-IAM synthetic handler calls (bill versions, 30-day Trash restore/permanent deletion, heading persistence, signed avatar upload/download/removal), 111 preflights across the approved origins, and readable unauthorized gateway responses. MSME previously passed 10 synthetic calls and 24 preflights. Synthetic rows and files were cleaned; no real client records were edited. Trash/profile/column-label flags are enabled in the single ignored local frontend/.env, and the localhost development server was restarted. Valid signed-in browser verification remains distinct from the trusted-IAM handler checks. The owner still performs production frontend build/publication and supplies the same flags in hosting.

The implementation details and earlier release procedure below are retained for reference; this checkpoint supersedes earlier pending-cutover statements.

# NyayDesk deployment

The Node migration and responsive frontend are local. Do not treat the previously approved CORS-only change as approval to deploy this release.

Use the existing invoice-ledger-stack and msmepetitions-stack in us-east-1. Do not create a replacement stack containing the existing table or bucket names. Keep current Cognito pool/client parameters. Current private configuration, rollback packages and the proposed plan belong in ignored .invoice-ledger-artifacts/cloud-cutover/.

Before requesting approval, package and test all operations, lint both SAM templates, verify a non-root identity and active Free account credits, capture existing stack templates/parameters and download current Lambda ZIPs. The 13 December 2026 plan is recorded privately with template and operation hashes.

After explicit approval:
1. Reverify identity, region, plan and credits.
2. Create on-demand backups of all three retained tables and verify AVAILABLE.
3. Use backend/deploy-stack.ps1, which checks every package file and prepares without execution. Package the two backend templates into the approved artifact bucket. Use existing stack parameters, adding the existing CloudFront frontend origin to the MSME CloudFrontOrigin parameter.
4. Create change sets with CAPABILITY_NAMED_IAM. Review every resource change. Reject replacement/deletion of tables, buckets or Cognito resources, owner-key changes and unexpected IAM expansion.
5. Execute only the reviewed in-place changes. Existing grouped-function IDs/names are reused by one operation each. Remaining independent operations and API permissions are added. Layer references are removed, Trash TTL is enabled and invoice operation logs have 14-day retention.
6. Check OPTIONS and readable unauthenticated errors for all routes and origins. Test signed uploads/downloads and authenticated session, versions, immutable revisions, registers, backups, profile images and Trash using synthetic records in a private signed-in session.
7. Enable Trash/avatar/column-label flags only after successful verification. Supply the operation variables to frontend hosting. The owner builds and publishes the frontend.
8. Keep rollback packages until acceptance. On failure, pause deletion, restore previous stack/code artifacts and preserve existing data and Trash rows.

backend/deploy-lambda.ps1 is for approved code-only updates after an operation exists in its stack. It does not create API routes or update a runtime. backend/deploy-all-lambdas.ps1 selects operations through operations.json and must be used separately for each stack/domain. SAM is required for this first cutover.

The production frontend build and publication have not been run by the agent. No client records, S3 files or Cognito configuration were changed during local implementation.

The final private plan lists 224 deployed files. The latest readiness refresh encountered an AWS CLI credential-cache error. Reauthenticate ddg and require fresh successful identity/Free-plan/credit checks before approved deployment; a previously positive credit snapshot is not a replacement for that check.

Current cloud checkpoint (13 December 2026): MSME is UPDATE_COMPLETE on 14 Node.js 24 operations, with 10 live isolated synthetic checks and 24 public preflights passed; synthetic rows were removed. Invoice cutover failed on an empty SAM-generated API method map and remains UPDATE_ROLLBACK_IN_PROGRESS on InvoiceLedgerTable. Corrected explicit methods and per-method Cognito/public-OPTIONS definitions are ready locally; their processed MSME counterpart passed review and deployed. Invoice retry must wait until AWS finishes rollback. The published invoice session preflight still passes. All three retained-table backups are AVAILABLE. Trash/profile/column-label flags stay false; frontend build/publication remains pending. Existing cutover approval remains recorded; no repeat approval is needed for the same corrected scope.
