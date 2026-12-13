# NyayDesk handoff

Current release: 13 December 2026.

## Cloud and application

Both stacks reached UPDATE_COMPLETE: 48 invoice operations and 14 MSME operations run Node.js 24 without shared Lambda layers. Existing tables, buckets, APIs and external Cognito identifiers were preserved. Trash TTL is enabled on expiresAt. Three DynamoDB backups remain in AWS; source cleanup does not delete cloud backups or client data.

Live verification passed 16 trusted-IAM synthetic invoice calls covering versions, Trash recovery/permanent deletion, column headings and signed profile images; 111 invoice preflights and readable unauthorized responses passed. MSME passed 10 synthetic calls and 24 preflights. Synthetic rows/files were cleaned. These checks are distinct from valid signed-in browser acceptance.

Use http://localhost:3000 for development. The current origin allowlist rejects 127.0.0.1 and LAN IP origins unless separately approved/configured. Check the actual browser URL before diagnosing another CORS report.

The three local frontend feature flags are enabled. Hosting must receive the same values before the owner builds/publishes. Do not run a production frontend build on the owner's behalf.

## Maintain and deploy

Edit backend/src, then package with backend/package-handlers.mjs. backend/generate-templates.mjs preserves storage identities and produces both infrastructure templates and backend copies. backend/verify-api-template.mjs checks processed API methods, Cognito protection and public OPTIONS: SAM lint alone missed an empty-method regression, now corrected.

The shared operation log group uses the existing IAM log prefix. TTL changes can hit DynamoDB's change interval; inspect service events and avoid concurrent console edits during a stack update.

See account-migration-guide.md for a new account, invoice-ledger-deployment.md and backend/MIGRATION_SOP.md for updates, and invoice-ledger-checklist.md for release checks. Keep all operation packages, contracts, generators, lockfiles, templates, active tests, PDF/font resources and required dependency attributions.

## Owner-approved cleanup

The owner explicitly requested deletion of inactive files and separately approved removing retired Python runtime/tests, archived resume/E2E sources, historical guides, the old prompt PDF, pytest configuration, duplicate smoke script and four obsolete CORS/retirement files. Active Node/Jest/cloud-smoke tests remain. The prior instruction to preserve those retired source folders is superseded by this explicit cleanup approval.

The visible third-party notice footer link was removed. Required attribution files remain distributed with frontend/backend dependencies. No live AWS resources or client records were changed by cleanup.

Cleanup verification: 174 retired source/document/script files, unused Python environment and generated Python caches were deleted. The temporary cleanup ZIP and manifest were deleted after 26 backend tests, 18 frontend navigation tests and TypeScript passed. All 62 operation packages, import resources, current templates and fresh-account deployment prerequisites remain. Required dependency attribution files remain; the visible footer link is removed.
