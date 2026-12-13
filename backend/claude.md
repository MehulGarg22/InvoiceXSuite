# NyayDesk backend

All 62 REST operations have standalone Node.js 24 ESM packages locally. Both existing stacks now run the deployed Node operations. CORS behavior is defined in the current HTTP source and SAM templates.

## Source and packages

- routes.json maps HTTP method/path, operation folder and frontend endpoint variable. operations.json adds the existing stack and SAM logical ID.
- Edit src/*.mjs and matching TypeScript Zod contracts, then run node package-handlers.mjs. Each shallow operation folder contains a readable entry.mjs and self-contained index.mjs exporting handler. SDK and validation dependencies are pinned and bundled. Document import operations include their isolated parser, PDF resources and notices.
- generate-templates.mjs maintains infrastructure templates and equivalent path-adjusted backend templates. No deployed shared layers or workspace node_modules are required.
- records.mjs handles bills/revisions/presets/settings/Trash; files.mjs handles signed images/originals/exports; registers.mjs handles petitions/recoveries; imports.mjs handles bounded extraction; backup.mjs handles atomic restore/maintenance; profile.mjs handles avatars. http.mjs and aws.mjs provide the shared source contracts, bundled independently into each operation.

## Data and security

Ownership comes only from verified Cognito ID-token claims: token_use=id, aud=current public client, sub=current tenant. API Gateway verifies signatures. Direct event examples may only be invoked by trusted IAM callers; they do not turn user-supplied claims into authentication.

Preserve PK USER#<sub>, existing SK prefixes, string data JSON, numeric version and users/<sub>/ S3 prefixes. Owner-scoped Query/Get operations replace full-table scans. Compare-and-swap retains the exact original serialized JSON for compatibility with existing records. Use conditional transactions for versioned changes, immutable revisions and restores.

Restores allow at most 100 distinct keys, 320 KiB per item, and a conservative 4 MiB transaction budget including prior-value conditions. Failed validation never produces a partial restore. Signed uploads are create-only with SHA-256 and content validation. Downloads preserve original bytes.

Trash expires logically after 30 days; DynamoDB TTL removes expired recoverable rows asynchronously. Maintenance preserves attachments while recovery is possible. Restoring increases the version; permanent deletion retains an ID tombstone. Active-record ZIP backups do not include Trash.

PDF/DOCX/text input is limited to 2 MiB. PDF extraction runs in a child process with an eight-second deadline and 160 MiB heap; page/text/decoded-stream/expansion limits also apply. DOCX rejects unsafe paths, entities, encrypted documents and embedded executable content.

Optional columnLabels is identical in frontend models and src/contracts.ts, preserving older snapshots. Labels travel through saves, copies, revisions, presets and backups.

## Verification and operations

Run npm test from backend/ for the focused Node suite; lint both templates in us-east-1. Do not run archived Python suites. events/*.json contains synthetic invocation shapes; write operations require an appropriate validated body.

deploy-stack.ps1 prepares an approved in-place SAM change set without executing it. deploy-lambda.ps1 is for approved code-only updates after an operation exists. Both verify identity, active Free credits, region and reviewed package hashes. download_lambdas.ps1 captures rollback packages. import-dynamodb-data.ps1 defaults to dry run; approved imports are create-only atomic transactions.

All live mutations need a concrete plan and explicit approval. Preserve retained tables, buckets, Cognito identifiers and stack parameters. See MIGRATION_SOP.md. Retired Python handlers, local server and inactive test archives were deleted with explicit owner approval. Current Node tests and new-account deployment tools are retained.
