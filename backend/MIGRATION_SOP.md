Current release checkpoint: Cloud cutover completed on 13 December 2026. Both existing stacks are UPDATE_COMPLETE: 48 invoice and 14 MSME Node.js 24 operations, no shared layers. All three table backups remain available. TTL on expiresAt is ENABLED. Invoice live checks passed 16 trusted-IAM synthetic handler calls (bill versions, 30-day Trash restore/permanent deletion, heading persistence, signed avatar upload/download/removal), 111 preflights across the approved origins, and readable unauthorized gateway responses. MSME previously passed 10 synthetic calls and 24 preflights. Synthetic rows and files were cleaned; no real client records were edited. Trash/profile/column-label flags are enabled in the single ignored local frontend/.env, and the localhost development server was restarted. Valid signed-in browser verification remains distinct from the trusted-IAM handler checks. The owner still performs production frontend build/publication and supplies the same flags in hosting.

The implementation details and earlier release procedure below are retained for reference; this checkpoint supersedes earlier pending-cutover statements.

# NyayDesk migration procedure

Read ../docs/nyaydesk-upgrade.md and ../docs/invoice-ledger-deployment.md. The full 62-operation Node implementation is packaged locally. Production still uses its existing handlers until the reviewed cutover.

1. Run npm ci, node package-handlers.mjs, node generate-templates.mjs and npm test from backend/. Lint template.yaml and msmepetitions-template.yaml in us-east-1. Run frontend typecheck and focused one-shot Jest tests. The owner runs the production frontend build.
2. Capture current stack templates, parameters, retained-resource names, Lambda configurations and code ZIPs into ignored private artifacts.
3. Verify non-root identity, us-east-1, active Free account plan and positive credits. Present exact stacks, changes, code hashes and rollback steps. Obtain explicit owner approval before any AWS mutation.
4. Use deploy-stack.ps1 to prepare change sets without executing them. It verifies reviewed template and every package file hash. After approval, create and verify backups for all three tables. Upload the reviewed operation packages and create in-place change sets with CAPABILITY_NAMED_IAM.
5. Reject any retained storage replacement or owner-key change. Review Node runtime, independent routes, public OPTIONS, removed layer references, new Trash TTL and log retention.
6. Execute the reviewed change sets and verify gateway CORS, ID-token sessions, private signed files and authenticated synthetic workflows.
7. Set REACT_APP_TRASH_ENABLED=true, REACT_APP_PROFILE_ENABLED=true and REACT_APP_COLUMN_LABELS_ENABLED=true only after their deployed routes pass. Update hosting operation variables and let the owner build/publish.
8. Keep prior templates and Lambda ZIPs for rollback. Keep deletion paused if Trash is disabled. Never advertise recoverable deletion while routing to the old destructive handler.

No new stack, table, bucket, Cognito pool, billing-plan conversion or client-data import is part of this cutover.
