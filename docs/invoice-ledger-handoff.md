## Verification on 13 December 2026

- CRA typecheck passed.
- Full Jest run passed 39 suites and failed one stale PUT-route assertion. Corrected the assertion to use an invoice ID and reran its suite, which passed all nine tests. All 268 tests passed across these runs.
- Four Node session and gateway tests passed.
- Both local SAM templates passed lint during the session migration.
- Installed Edge verified the sign-in page has no horizontal overflow at 320px and 1440px. Authenticated workspaces and dialogs still need layout verification.
- Standard react-scripts start compiled successfully with no TypeScript issues on port 3001 because port 3000 was occupied.
- Only frontend/.env remains among the six application configuration files. It is gitignored. package.json has no proxy or start:local entry.
- No production frontend build or AWS mutations were run.
- Direct cloud sign-in and production CORS behavior remain unverified. Local definitions require an approved deployment.
- A full Node backend migration and the requested UI redesign remain pending.

---

## Migration status on 13 December 2026

Work from D:\project\NyayDesk\backend. This checkout is in transition. Only the session Lambda has moved to standalone Node.js 24 ESM. The other ten handlers still use Python and their existing contracts. Do not describe the full migration as complete.

The sole application environment file is ignored frontend/.env. npm start runs react-scripts start and calls Cognito, the two REST API stages and signed S3 URLs directly. No local API or storage proxy is part of this workflow. The frontend install helper only copies the PDF worker.

Use REACT_APP_UserPoolId, REACT_APP_ClientId, REACT_APP_BASE_URL, REACT_APP_MSME_PETITIONS_BASE_URL and INLINE_RUNTIME_CHUNK=false. Every REST operation has its own endpoint path variable. See backend/routes.json for the full method, path, variable and planned Lambda folder mapping. Profile routes in that manifest are proposed and have no deployed implementation yet.

Local SAM definitions allow localhost:3000, Netlify and the configured CloudFront origin. Pass CloudFrontOrigin to the MSME stack. Session OPTIONS is public and returns 204. GET uses verified Cognito ID-token claims, aud and sub. Gateway error responses include CORS headers. Browser behavior against AWS remains unverified until these changes are deployed with separate approval.

Existing logical IDs and storage resources are preserved. Never replace or import over existing tables and buckets during code migration. AWS mutations require verified Free account plan, credits, non-root identity, us-east-1 and explicit approval of the concrete deployment plan.

The remaining work includes the other standalone Node handlers, profile operations, domain service extraction, the responsive UI upgrade, operational scripts and full feature preservation checks. Do not remove Python source until its replacement preserves the existing data and concurrency contracts.

---

# InvoiceLedger implementation handoff

## Phase 1 complete

Implemented and verified the shared Python package and five Lambda groups. The owner approved Phases 2, 3, and 4. The four implementation phases are complete. The owner runs the production frontend build and approves AWS work separately. Run commands in this handoff from the inner project root at D:\project\InvoiceLedger\backend.

## Phase 2 implementation plan

The completed work and verification are recorded at the end of this handoff. The original Phase 2 work items were:

1. Read `backend/tests/test_invoice_phase1.py`, the models and operations in `backend/invoice_ledger_common`, and the routes in the five `backend/lambdas/invoice-ledger-*` folders. Run the focused suite below before modifying integration code.
2. Add `invoice-ledger-exports`, `invoice-ledger-originals`, `invoice-ledger-import`, and `invoice-ledger-backup-maintenance`. Reuse `file_record_key`, `file_key`, `pending`, `complete`, `download`, `remove_file`, and the conditional `S3Files.write`. Keep original bytes associated with an `ORIGINAL#<invoiceId>#<id>` record. Unclassified import text belongs in the import review.
3. For backup, model and validate proposed changes before publishing metadata. Resolve all three asset references against complete, correctly typed assets in the resulting tenant state, including assets archived from the picker. Stage and verify any missing immutable objects first, then use one conditional metadata transaction. Reject an oversized restore before metadata changes. The current storage method caps each transaction at 100 distinct keys and checks the aggregate size. Preserve conditions on unchanged referenced records where needed, and design cleanup for staged uploads that cannot be published.
4. Handle invoice and file tombstones in maintenance. Deleted invoices and their revisions are hidden through every Phase 1 invoice/revision route. Archived completed assets are hidden from the catalogue and still resolve in saved documents. For pending upload retirement, wait for signed URL expiry before sweeping bytes again. Preserve tombstone IDs so stale requests cannot revive deleted data.
5. Wire the loopback local server, SAM template, packaging, scripts, and smoke tests to the new Lambda groups. The copied app's local server, SAM configuration, scripts, frontend, and legacy tests still target the prior app. Retire the old backend entry points and deployment naming when the new integration is ready. The frontend migration belongs to Phase 3. Keep the copied deployment scripts out of the InvoiceLedger release workflow.
6. Verify the REST v1 route and Cognito paths, all AWS names and region, IAM and CORS, Linux artifacts, and the full backend suite. Run smoke operations only in an environment authorized by the owner. Request approval before Phase 3.

## Phase 3

Implement the React and TypeScript workspace on CRA 5.0.1 with Axios, amazon-cognito-identity-js, HashRouter, and port 3000. Use React PDF, pdfjs-dist, Zod, React Hook Form, dnd-kit, and fflate. Implement document editing, reuse of branding assets, and the advocate-expense-bill, classic-tax, modern-saas, minimalist, compact-freelance, and detailed-ledger templates. Verify Pydantic and Zod parity, then request Phase 4 approval.

The advocate template uses generic placeholders for a centered logo, issuer and designation, a mobile/email strip, office and residence addresses, recipient, enclosure text and date, centered underlined Expenses, a bordered S.No / Party Name / Particular / Amount table, a total row with amount in words, a bottom-left thank-you, and signature and stamp.

## Phase 4

Complete frontend integration, production readiness checks, and release handoff. The owner runs the frontend production build. Any AWS mutation requires explicit owner approval and a Free-plan check.

## Contracts

- Use InvoiceLedger naming, invoice-ledger physical resource prefixes, INVOICE_LEDGER environment variables, and us-east-1 exclusively. Target Python 3.13 x86_64 with domain Lambda handlers and a shared package. Production excludes FastAPI, Mangum, Starlette, and Uvicorn.
- Use AWS::Serverless::Api, prod stage, and REST v1 proxy events. Apply configured-origin CORS to success, preflight, and default gateway error responses. Reference the external Cognito user pool and client through parameters. Use aws apigateway for smoke checks.
- Authenticate with Cognito USER_SRP_AUTH and send the ID token. Validate verified gateway claims for token_use, audience, expiry, and subject. DynamoDB partition is USER#<sub>. S3 begins users/<sub>/. Use Query and tenant-scoped IAM permissions. Keep credentials and real personal data out of source.
- Use versioned documents, conditional writes, immutable revisions, and atomic restore. Enforce a 320 KiB record cap. Verify object bytes with SHA-256 and use conditional creation. Import PDF, DOCX, and text in a bounded subprocess. Preserve originals and keep unknown fields absent or unclassified.
- Require complete same-owner logo, signature, and stamp assets. Preserve all three references in invoices, revisions, presets, and backup restore. Support asset sizing and validation.

## Module checkpoints

- Models use schemaVersion 1, bounded fields, decimal strings for money, visibility toggles, and three independently sized branding slots.
- Storage uses DynamoDB Query, tenant partitions, conditional writes, bounded atomic transactions, SHA-256 verification, and conditional S3 file creation. Memory adapters cover local use.
- The bounded PDF, DOCX, and UTF-8 worker returns extracted fields and review text. Explicitly headed PDF tables support wrapped party and particular cells. The reference bill supplied with the task was used for local verification and no personal values were embedded in the source or fixtures.
- Auth validates verified REST authorizer claims for the Cognito ID token and derives the tenant from the subject.
- HTTP implements REST v1 dispatch with configured-origin CORS, no-store and nosniff headers, and structured validation errors.
- Operations validate all three branding asset kinds, generate tenant file and record keys, sanitize download filenames, and support conditional uploads and safe retirement.
- Session returns the verified subject.
- Invoices support CRUD, draft duplication, and copying selected sections with a same-currency check for line items. The copy payload includes version, sourceId, sourceVersion, and sections. DELETE tombstones the invoice.
- Revisions are immutable with a conditional parent check on creation. Restore takes the current invoice version in a JSON body and revalidates all branding assets.
- Assets support pending upload, completion, listing, download, and safe retirement. Completed asset deletion archives the asset from the picker so existing invoices and revisions can still resolve it.
- Presets validate branding. Settings reads return a version of zero for new users. Updates require the current version and return the next one.
- The Phase 1 tests cover shared modules, HTTP behavior, tenant isolation, and all five Lambda entry points.

## Phase 1 verification

`$env:PYTHONPATH = (Resolve-Path -LiteralPath backend).Path; backend\.venv\Scripts\python.exe -m pytest backend/tests/test_invoice_phase1.py -q`

- Focused Phase 1 suite passed all 12 tests.
- The full backend suite passed all 58 tests. It reported one deprecation warning from the copied legacy test client.
- A read-only import of the sample bill recovered issuer and designation, recipient, date, both line items with party and particulars, and the total.
- No AWS deployment or frontend production build was run. The new Lambda responses and storage calls were verified locally.


## Phase 2 checkpoints

- Phase 1 prerequisite verified after owner approval. All 12 focused tests passed.
- Implemented exports, originals, and multipart import Lambdas. Imports can preserve exact bytes as an original, and exports validate the saved revision and all branding references.
- Implemented backup manifest, paged backup data, checksum-bound staging, atomic restore, and paged retirement. Restore checks all three branding references and publishes staged objects only with their backup metadata.
- Rewired the loopback server to all nine REST v1 groups and moved the previous backend runtime to test fixtures. The new loopback server uses in-memory stores, signed local file URLs, and the localhost:3000 origin.
- Added the us-east-1 SAM REST v1 stack with external Cognito, explicit routes and CORS, tenant-scoped IAM, private storage, and CloudFront with OAC. Updated the SAM config example.
- Added local startup and Python 3.13 cross-platform packaging and artifact verification scripts for the nine functions and shared layer.
- Added the guarded deploy, frontend upload, REST API smoke, and teardown scripts. Deploy and teardown reject stack names outside the invoice-ledger namespace.
- Added release and license tooling under InvoiceLedger names, removed retired ddg-* scripts from the active script directory, and documented the active backend and AWS environment.
- Added Phase 2 tests for attachment lifecycles, multipart byte fidelity, atomic restore, staged-file cleanup, tenant isolation over loopback HTTP, and parity across all 42 SAM API routes.
- Confirmed deploy and teardown reject unrelated stack names before any AWS command. Found and corrected the SDK's default global S3 endpoint so browser upload and download URLs use the regional hostname required by the frontend policy.

## Phase 2 API handoff for Phase 3

- Use the REST routes in the nine Lambda `ROUTES` maps as the canonical API surface. The local server starts with `./scripts/invoice-ledger-local-backend.ps1`. Use `http://localhost:8000` for API requests from `http://localhost:3000`. Loopback may select a development tenant with `X-Invoice-Ledger-Dev-User`. Production sends the Cognito ID token as the Authorization header.
- Files use a request, upload, completion, and download lifecycle. Create metadata with an ID, MIME type, byte length, and lowercase SHA-256 hex. PUT every signed header returned in `upload.headers`. Complete with the attachment's `/complete` endpoint. Downloads have short-lived URLs. Resolve relative development file URLs against the API origin.
- Render and save a revision before exporting. Export metadata adds the revision ID, sanitized filename, page count, template version, renderer version, and optional label. Exports and originals live under `/api/invoices/{invoice_id}/exports` and `/api/invoices/{invoice_id}/originals`.
- `POST /api/import/text` accepts a JSON `text` field. `POST /api/import/file` and `POST /api/invoices/{invoice_id}/import/{original_id}` accept exactly one multipart field named `document`. The latter returns both the review and a complete original with exact source bytes. Display unclassified text and let users review extracted values.
- Build backup downloads from `GET /api/backup/manifest` and paged `GET /api/backup/{collection}`. Follow the cursor even if a filtered page is empty. Include file bytes separately using the normal download URLs. To restore, send one of `asset`, `original`, or `export` to `POST /api/backup/stage`. Include `invoiceId` for an original or export. Follow the returned signed upload, then submit the backup with `mode`, `confirmed: true`, and `backup` to `POST /api/backup/restore`. Merge keeps matching stored IDs. Replace updates matching mutable IDs atomically and retains records absent from the archive. The transaction includes metadata and reference checks. File bytes are uploaded and verified before it commits. The API caps the JSON body and the transaction at 100 combined record writes and checks.
- Maintenance endpoints are `POST /api/maintenance/abandoned-uploads` with collection assets, originals or exports, and `POST /api/maintenance/invoices/{invoice_id}` with collection revisions, originals or exports. Both accept a cursor. File cleanup waits out active signed upload reservations. Tombstones prevent late reuse.
- Billing amounts serialize as decimal strings. Settings writes require the current version. Invoices start at version 1 and updates and revision restores require the current version.

## Phase 3 starting steps

1. Wait for owner approval. Read the API handoff and Phase 1 model contracts, then inspect the existing CRA entry points and auth client.
2. Switch the frontend configuration to the InvoiceLedger API and implement a strict REST client and Zod contracts. Wire Cognito USER_SRP_AUTH and ID-token auth, with an isolated loopback development mode.
3. Build invoice and expense-bill workflows and the six templates listed above. Use only generic example data in the advocate layout.
4. Verify frontend typecheck, tests, and browser workflows. The owner runs the production build. AWS publication and deployed smoke checks remain subject to separate approval.


## Phase 2 verification and status

Phase 2 is complete. Phase 3 was approved and its final status appears below.

- Before implementation, the required Phase 1 pytest suite passed 12 tests.
- Final `backend/.venv/Scripts/python.exe -m pytest -q` passed 67 tests, including 9 Phase 2 tests. The only warning came from the frozen pre-conversion Starlette test client.
- `sam validate --lint --template-file infrastructure/template.yaml --region us-east-1` passed.
- `scripts/invoice-ledger-build-lambda.ps1` produced ten ZIPs in `.invoice-ledger-artifacts`. The standalone `scripts/invoice-ledger-verify-lambda.py` verified the nine functions, one Linux x86-64 Python 3.13 layer, and all 42 REST routes.
- All PowerShell scripts parsed. Both deployment and teardown rejected an unrelated stack name before an AWS command.
- The template expects the existing CloudX Suite user pool in the deployment account. Live Cognito/API Gateway/S3/CloudFront behavior requires a separately approved AWS deployment. Phase 2 made no AWS mutations and did not run the frontend build.


## Phase 3 checkpoints

- Phase 2 prerequisite passed after approval. The backend suite passed 67 tests with one frozen-fixture warning. SAM lint passed in us-east-1.
- Updated Pydantic document contracts for financial editor fields and defaulted new snapshots and presets to advocate-expense-bill. Phase 1/2 keys remain compatible. Issuer and snapshot branding references are validated together.
- Added strict Zod wire contracts and deterministic decimal arithmetic and amount-in-words helpers. New frontend drafts select the advocate expense bill by default.
- Added Cognito ID-token session refresh, password recovery, and the typed Axios REST client for all Phase 2 domains. Checksummed file requests carry only their signed storage headers.
- Implemented all six searchable PDF layouts and PDF.js preview. The advocate layout follows the redacted reference, including the four-column grid, continuation pages, and signature and stamp placement.
- Wired authenticated document routes with the default-first create dialog, editor, draft recovery, asset picker, imports, revisions, exports, presets, and PDF preview.
- Switched the CRA entry points, public manifest, and loopback proxy to InvoiceLedger. Archived the copied resume frontend outside active source and test paths.
- Added tests for the Pydantic fixtures, deterministic calculations, multi-user authentication, password reset, API errors and paging, and all three branded asset uploads.
- Rendered generic documents in all six templates and checked A4 and Letter sizing, searchable text, link annotations, and branding. Adjusted heading spacing after reviewing the renders.
- Added a backend test against the shared parity fixture and checked that copying sections preserves their active values when earlier and newer schema fields coexist.
- The localhost:3000 Playwright workflow passed for default-template creation, editing, manual pagination, PDF.js preview, save, and browser PDF download.

## Phase 3 complete

- Template IDs in selector order are `advocate-expense-bill`, `classic-tax`, `modern-saas`, `minimalist`, `compact-freelance`, and `detailed-ledger`. The default for new drafts, the create dialog, Pydantic snapshots, and presets is `advocate-expense-bill`. Existing documents retain their saved template.
- The Pydantic and Zod contracts use `schemaVersion: 1`. New fields include fiscal and contact fields on the issuer and recipient, document and cover details, discount and page-break controls on individual rows, and a Design object for A4/Letter, typeface, coloring, page numbers, continuation headers, and amount-in-words system. Legacy party names, document type and number, and snapshot text fields remain readable. Branding references can be supplied on the issuer or the snapshot. Conflicting values are rejected.
- Money uses decimal strings on the wire. The editor calculates in minor units with half-up rounding. A line with neither an explicit amount nor both quantity and unit price stays unresolved. A supplied line amount is the base for any explicit discount and tax. The optional document total and amount-in-words overrides preserve typed or reviewed values.
- Production auth uses the Cognito ID token and the verified `/api/session` owner. It supports SRP, new password, SMS/TOTP, and password reset. Sign-out clears only that tenant's local draft keys. The CRA development proxy accepts the configured loopback origin. Signed uploads carry their S3 headers and exclude the API auth header.
- The active editor supports versioned saving, draft recovery, three branded assets, import review, originals, revisions, exports, presets, and PDF preview and download. The typed client covers backup and maintenance endpoints for Phase 4's workspace controls.
- Verified `npm.cmd run typecheck`, all 14 CRA Jest tests, and all 69 backend tests. The backend reported the existing legacy-fixture warning. SAM lint passed at the Phase 2 prerequisite gate. The refreshed layer and nine Linux Lambda ZIPs passed the artifact verifier.
- Playwright verified the default create dialog, edit and save, and a two-page PDF.js preview and download on localhost:3000. All six layouts rendered with generic data. PDF checks covered A4/Letter sizing, text extraction, links, three branding images, continuation tables, and totals. Only layout characteristics were taken from the reference bill.
- No frontend production build or AWS mutation was performed. Live Cognito and AWS smoke checks require a separately approved deployment.

## Phase 4 approved starting steps

1. After owner approval, read the Phase 3 notes here and review `frontend/src/components/invoices`, `frontend/src/models/invoice.ts`, and `frontend/src/services/api.ts`.
2. Polish the document workspace, responsive and accessible interactions, loading and failure states, and navigation. Wire remaining workspace controls for backup and maintenance to the typed client.
3. Check the production configuration and local flows. Run typecheck, Jest, Playwright, backend pytest, and SAM lint as applicable. Preserve the owner-run frontend build gate and the separate AWS approval gate.


## Phase 4 checkpoints

- Verified Phases 1–3 before changes. Backend 69 passed with the frozen-fixture warning, CRA Jest 14 passed, and TypeScript passed. The advocate template remained the Pydantic and Zod default.
- Added backwards-compatible archive, page design and branding preset fields to the shared schema. The four-column advocate template remains the default.
- Built the final document dashboard with status and archive filters, search, sorting, persistent view and theme preferences, keyboard-operable dialogs, and dashboard actions.
- Implemented private fflate ZIP export, checksum and inventory preview, and server-atomic merge/replace restore with resumable conditional file transfers.
- Added the import review, immutable history/branching, exact PDF archive with retry, and original-file management dialogs.
- Added the split-pane editor with mobile pane tabs, Content/Design/Checks, dnd-kit and keyboard row movement, local draft recovery, undo/redo, conflict recovery, and reusable branding presets.
- Applied responsive light, dark and system styling, semantic document status, focus and numeric treatments, and the third-party notices footer.
- Connected palette, margins, typography scale, spacing and individual branding placement to all PDF layouts.
- Added six browser regressions for the advocate PDF and all template choices, branding reuse, exact imports/exports with retry, revisions/conflicts and offline edits, ZIP restore modes, and mobile keyboard and axe checks.
- Updated the README, contributor guidance, architecture, deployment, checklist and user guide. Archived the old deployment instructions away from the active docs.
- Added ZIP regression checks for transfer ordering, unsafe entries, checksums, and restore limits.
- Backend verification passed with 69 tests and the existing frozen-fixture warning. SAM lint and both Linux packaging and standalone verification passed for all ten Python 3.13 x86-64 ZIPs and 42 routes. Reviewed the dashboard and split-pane editor in a local Chromium capture using synthetic records.

## Phase 4 Complete

- The default remains `advocate-expense-bill` in Pydantic, Zod, the create dialog, and the first position in the selector. The five other template IDs and existing saved selections are preserved.
- The workspace now has light, dark, and system themes, document filtering and archiving, a split-pane and mobile editor, undo/redo, save status and offline/conflict recovery, line-item sorting, design controls, checks, and brand presets. Import, History, Export, and Backup & Restore are keyboard-accessible dialogs.
- The browser tests verified searchable A4 PDFs with vector table borders and links, all six template selections, Letter output, three branding assets and preset reuse, byte-for-byte originals and exports, immutable revisions, offline draft recovery and 409 resolution, ZIP merge and replace, archive filtering, and mobile axe and keyboard checks. Sample records and generated files contain generic values only.
- Final results were 69 passing backend tests, 17 passing Jest tests, a clean TypeScript check, and 6 passing Playwright scenarios on localhost:3000 and localhost:8000. SAM lint passed in us-east-1. The build script and standalone verifier passed for ten Linux x86-64 Python 3.13 ZIPs and 42 REST API routes.
- The owner runs `npm run build` manually from `frontend`. No production frontend build or AWS mutation took place. Deployed Cognito and AWS smoke checks remain for a separately approved Free-plan deployment. See [Deployment](invoice-ledger-deployment.md) and the [release checklist](invoice-ledger-checklist.md).

## One-command local development

- `npm.cmd start` from `frontend` runs the React workspace on `http://localhost:3000` and uses its deployed API and private S3 storage in `us-east-1`. The launcher reads public client settings from the gitignored `frontend/.env.production.local`. Cognito sign-in uses the real per-user workspace.
- `npm.cmd run start:local` uses the in-memory Python backend on port 8000. Playwright starts both isolated services.
- Hosted verification returned HTTP 200 for the React shell with port 8000 unbound. An unauthenticated request through `/api/session` reached API Gateway and received its Cognito 401. TypeScript, all 18 Jest tests, and all six isolated Playwright scenarios passed. A mocked S3 relay verified that signed paths and upload headers were preserved.
- Live verification used unauthenticated requests. No AWS resources were changed and no production frontend build ran.

## Localhost authenticated session investigation

- Reproduced the signed-in localhost failure. Cognito issues an unexpired ID token for the deployed pool and public client. Both raw and Bearer authorization headers reach the expected session Lambda and receive its 401 response.
- Prepared a shared auth change accepting finite decimal and exponent-form numeric expiry claims. Existing integer expiry values remain supported. Regression checks reject expired, boolean, non-finite, and malformed values. The live authorizer expiry representation remains unverified.
- Full backend suite passed with 69 tests and the existing legacy fixture warning. Linux Python 3.13 packaging and artifact verification passed for nine functions, one layer, and 42 routes. SAM lint passed.
- Deployment was blocked at artifact upload because the ddg AWS session expired. The other authenticated profile is root and was excluded. No stack change was applied. Refresh the ddg non-root session, prepare and inspect the stack change set, then deploy and verify the existing browser session before declaring this issue resolved.

## Authentication patch deployed

- Refreshed ddg credentials verified as non-root. Free plan remained ACTIVE with positive credits and a future expiration date.
- Reviewed the CloudFormation change set, then applied the shared expiry-parsing patch to invoice-ledger-stack in us-east-1. The stack reached UPDATE_COMPLETE.
- The earlier localhost browser session was unavailable after navigating between sites. Localhost displays the sign-in form. Authenticated verification requires the owner to sign in again before the live rejection can be declared resolved.

## Live authentication and Netlify correction

- Audited all nine deployed Lambda handler sources and all shared-layer Python modules against local source before changes. They matched. Netlify's published Cognito source matched; its API differences were limited to localhost-only proxy behavior.
- Safe temporary Lambda diagnostics identified the rejected expiry value as API Gateway's UTC date string. The previously deployed numeric parser did not support that representation. Added explicit UTC-date parsing with regression coverage. Removed diagnostic code from the live session handler after collecting the result.
- Added the exact Netlify origin alongside CloudFront for Lambda CORS and S3 CORS. Replaced single-origin mock preflights with 32 public OPTIONS integrations using the existing nine handlers. The 42 application routes retain Cognito authorization. Gateway-generated errors echo the request origin without credential support.
- All 70 backend tests passed with the existing frozen-fixture warning. Lambda artifacts passed verification. Deployment and authenticated browser verification are in progress.

## Verified localhost and Netlify recovery

- The corrected deployment reached UPDATE_COMPLETE in us-east-1. All nine functions use the same new shared layer, whose Python source bytes match local source. The live session handler matches its source and temporary diagnostics were removed.
- Observed authenticated Documents dashboards at localhost:3000 and https://mybillers.netlify.app. Netlify session, settings, and invoices requests returned 200 after refreshing cached preflights.
- The deployment smoke script passed for all 42 REST application routes, Cognito ID-token authorization, CloudFront shell, preflight, and gateway error CORS headers. All 32 resource preflights passed for both Netlify and CloudFront origins. Private S3 CORS contains those exact origins.
- Backend tests passed with 70 tests and the existing frozen-fixture warning. SAM lint and Linux Python 3.13 artifact verification passed. The owner-run production frontend build gate was preserved.

## Bill dashboard shortcuts and filters

- Added Open and confirmed Delete actions to each card, plus focused-card shortcuts for Enter, D, A, H, X, and Delete. The slash key focuses search. Typing in fields and repeated or modified keystrokes do not trigger card actions. Successful deletion clears that owner's cached draft, and failed deletion keeps the card with an error in the dialog.
- Search includes issuer/company names and ISO, DD/MM/YYYY, DD-MM-YYYY, DD.MM.YYYY, and displayed bill dates. Added company suggestions, inclusive bill-date range filters, company sorting, both bill-date orders with undated bills last, All status, result counts, Clear filters, and Refresh.
- Verified TypeScript and the full Jest suite, including five dashboard regressions. Reviewed filters and card action wrapping in the running localhost dashboard. Live bills were preserved during verification.
- These frontend changes are available through npm start. Netlify publication awaits the owner's manual production build and frontend deployment. Updated the user guide with shortcut and filter behavior.

## Editor date validation correction

- Reproduced the error in the actual CRA browser bundle. z.iso.date() created a Date-type validator there, although Node and Jest accepted ISO strings. Switched date-only and timestamp validation to string-native methods and removed temporary browser diagnostics.
- Browser probes passed for valid and blank dates, impossible dates, due-before-issue dates, monetary strings, optional amounts, numeric design fields, and boolean visibility fields.
- Added readable schema error messages, a due-date minimum based on issue date, and unit/browser regressions for date round trips and clearing optional dates. Isolated browser verification is running on temporary ports 3110 and 8110 to preserve the owner's workspace on port 3000.

### Date fix verification complete

- TypeScript and all 25 Jest tests passed. All seven isolated Playwright workflows passed, including date save/reload/clear behavior, all PDF layouts, all branding assets, imports and exact archives, revisions and offline/conflict recovery, backup/restore, and mobile keyboard/axe checks.
- The broader browser run was repeated from frontend after correcting its test-only working directory so Python fixtures resolved. All temporary schema probes were removed from source.
- The fix is available in the local development frontend. Publishing the updated frontend on Netlify awaits the owner's manual production build and deployment.

## Enterprise interface redesign

- Reviewed current Carbon and GOV.UK guidance for grouped data tools, predictable navigation, accessible controls, and task-focused forms. Sources include https://www.carbondesignsystem.com/building-blocks/core/components/data-table/specifications and https://design-system.service.gov.uk/patterns/.
- Rebuilt the desktop shell with persistent document navigation, create and backup shortcuts, and responsive mobile behavior. Navigation and overview counts use real document filters and preserve existing creation dialogs.
- Applied a blue enterprise visual system across light/dark themes, document library, cards, forms, editor, preview toolbar, login, and dialogs. Added clearer save feedback and keyboard focus, larger controls, and reduced-motion support. Existing wire contracts and PDF design settings are preserved.
- TypeScript and all 27 Jest tests passed, including route/filter and create-dialog regressions. Reviewed the running local editor and library. Full browser workflow and accessibility verification is in progress.

### Interface redesign verification complete

- TypeScript and all 27 unit tests passed after the final changes. All eight browser workflows were verified. The first DOCX import attempt hit the existing parser timeout, and its focused rerun passed. The theme selector now has an explicit accessible label.
- The new navigation, populated document views, expandable company/date filters, visible Refresh and Clear filters, light/dark WCAG axe scans, and mobile layout without horizontal overflow passed browser verification.
- Reviewed the captured desktop and mobile screenshots with synthetic draft, issued, and paid bills. Preview files are in the ignored .invoice-ledger-artifacts directory as ui-dashboard-light.png, ui-dashboard-dark.png, and ui-dashboard-mobile.png.
- Updated the user guide. The redesigned frontend is available through npm start. Netlify publication awaits the owner's manual production build and frontend deployment.

## Six-second notifications, card status actions, and Android layouts (7 December 2026)

- Added a shared six-second timer for transient confirmations and action errors across documents, the editor, imports, exports, backups, revision history, password reset, theme changes, and preview actions. Repeated messages restart the timer; unmounting clears it. Persistent loading failures, validation results, offline state, and save-conflict controls remain actionable.
- Added a card Status action and S keyboard shortcut. The dialog offers Draft, Issued (unpaid), Paid, and Void using the existing wire contract. Saves use the current document version; a 409 reloads the latest document before a retry, preserving concurrent edits and all unrelated fields.
- Replaced sequential authentication/workspace startup screens with one persistent branded loading screen. Refreshed sign-in and password-recovery pages with a responsive split layout, system dark-mode colors, and reduced-motion support.
- Improved Android layouts with 48px touch targets, readable form inputs, single-column editor fields, wrapping preview controls, responsive card actions, safe-area footer spacing, and scrollable tab strips.
- Verification: CRA TypeScript check passed; all 35 Jest tests across eight suites passed. Browser checks passed on desktop Chrome, Pixel 7 emulation, and a 320px touch viewport, covering status saves, six-second expiry, new-document dialogs, editor/preview layouts, sign-in/recovery navigation, and horizontal overflow. Light/dark dashboard and entry-page axe scans passed. Tests used synthetic API interception, without account-data writes. Regression coverage is saved in frontend/tests/responsive-ui.spec.ts.
- No production build or deployment was run. Existing local development services were preserved. Android verification used Chrome emulation, not a physical handset. Broader backend, infrastructure, and release artifact checks were not rerun for this frontend change.

## PDF branding, autosave, export saving, and custom columns (7 December 2026)

- PDF import now reviews decoded embedded images, including transparent images and image masks, instead of discarding branding during text extraction. Assign a candidate as logo, signature, or stamp before applying. Optional page-region capture supports vector artwork or branding merged into a page, with both pointer/touch selection and keyboard-editable bounds. PNG assets are completed through the existing tenant-scoped upload flow before the draft changes; partial upload failures keep the review open. Existing original bytes remain unchanged.
- Added a two-minute autosave interval for valid dirty drafts while online, outside active dialogs or actions. Manual save, autosave, and export share a serialized save operation that preserves edits made during a request. Export saves first; failed saves, offline unsaved edits, and conflicts prevent export. Browser-local recovery and explicit conflict resolution remain in place.
- Removed the Tax rate % input from advocate-expense-bill forms. Other templates and existing stored tax values are preserved.
- Added up to six named custom text columns with per-item values, renaming, visibility, removal, PDF wrapping/pagination, history comparison, and section-copy support. Pydantic and Zod agree on identifiers, label/value bounds, limits, and unique column IDs. Empty backend fields are omitted to preserve the legacy wire shape. Deploy the updated backend together with the frontend before using custom columns against a hosted API.
- Validation: TypeScript passed; 46 Jest tests across 12 suites passed; 28 active backend tests passed (one existing Starlette/httpx deprecation warning). Desktop Chrome and Pixel 7 emulation passed full synthetic PDF workflows: embedded image extraction, vector-region capture, private asset upload, save-before-export, custom-column values, PDF text/image inspection, and conflict blocking. Captured exports contained both selected branding images and the custom column value. Saved browser regressions in frontend/tests/editor-workflows.spec.ts.
- The supplied screenshot was used as UI context. The user's original PDF was not supplied as a file, so PDF verification used a synthetic fixture with raster, transparency, and vector artwork. Existing imported documents should be re-imported to review their branding. No production build, AWS mutation, or deployment was performed; existing local development services were left running.

## Saved company clients, default letterhead, and verified signup (7 December 2026)

- Added an owner-scoped Saved Company Clients directory, merging company/client recipients from existing bills with validated local entries and retaining the latest contact information. New bill creation supports manual entry, existing/new companies, editable company-specific number suggestions with preserved prefixes and padding, and optional latest-bill item/custom-column copying with fresh row IDs and draft status. Cards provide New bill for client. Recipient fields provide Select saved client and Save client.
- Added My Default Profile to the desktop sidebar and mobile header. Letterhead/contact fields, stamp lines, branding uploads/selections/sizes, and default template save through the existing presets API. A stable named preset enables cross-device discovery; the preferred preset ID is stored per owner in localStorage. Only new bill creation auto-applies the profile. Existing documents are unchanged.
- Added Cognito signup, email confirmation, and resend support using the installed SDK callback contracts. Account creation is shown outside development mode and returns to sign-in after confirmation. Password mismatch, verification failures, password-policy failures, and disabled pool self-registration surface clear errors. No Cognito pool or infrastructure configuration was changed.
- Preserved strict Zod schemas and existing API contracts. Missing mocked presets/assets APIs remain safe for existing frontend tests. No backend or infrastructure files were edited.
- Verification: npm.cmd run typecheck passed. The complete Jest suite passed with --watchAll=false --runInBand: 86 tests across 19 suites. A single worker was used to avoid the parallel-worker timing issues observed earlier. No production build, Playwright, backend/AWS checks, or deployments were run. Mobile behavior was implemented in responsive CSS and was not browser-tested in this run, as requested.

## Cognito password policy update (7 December 2026)

- Applied the owner's explicit authorization to the configured frontend Cognito user pool in us-east-1. Verified a non-root AWS identity and a matching active Free account with positive, unexpired credits before the mutation.
- Changed MinimumLength from 8 to 6. Set RequireUppercase, RequireLowercase, RequireNumbers, and RequireSymbols to false, permitting all-number or all-letter passwords of at least six characters. Preserved TemporaryPasswordValidityDays at 7.
- Backed up the pool configuration outside source control and constructed the update from all existing supported settings. Checked for configuration drift before writing. A fresh DescribeUserPool response confirmed the requested password policy and preservation of every other supported updatable setting.
- No users were created, no verification emails were sent, and no passwords were reset as part of validation. No frontend build, application deployment, backend code change, or infrastructure-template change was needed. Verification completed at 2026-12-07T11:09:31.861Z.

## Stamp opt-in and bank details (7 December 2026)

- Fresh bills now explicitly start with stamp visibility disabled. Users can enable the existing stamp checkbox; saved document and preset visibility values remain preserved. Strict schemas were not changed.
- Removed the advocate-template restriction that hid bank details from the shared preview/export renderer. Entered bank details now render for all six templates.
- Added regression coverage for new-bill defaults, persisted stamp visibility, stamp rendering after enabling, and bank details across every template. Typecheck passed; Jest passed all 94 tests across 20 suites using --watchAll=false --runInBand. No build, Playwright, backend, infrastructure, or AWS changes/checks were performed.

## Company recipient display (7 December 2026)

- Recipient headers now show matching client/organization names once in both advocate and modern PDF layouts. Equality ignores capitalization, repeated whitespace, and Unicode compatibility variants. Organization alone is used when client and legacy names are blank; distinct contact and company names remain separate.
- Stored recipient details, address-book entries, strict schemas, and backend/infrastructure remain unchanged. Shared rendering covers preview and export.
- Regression tests cover all six templates: exact/normalized duplicate names, organization-only recipients, legacy names, and distinct contacts with address/email. Typecheck passed. Jest passed 124 tests across 20 suites with --watchAll=false --runInBand. No build, Playwright, or AWS checks were run.

## Remove client name action (7 December 2026)

- Added an explicit Remove client name button beneath Recipient > Client name. Clears both clientName and its legacy name alias, retaining organization and other contact fields. A blank client name uses the organization in preview/export; users can type a contact name again. Button is disabled when already empty or busy.
- Typecheck passed. Focused Fields and PDF Jest suites passed: 41 tests across 2 suites. No build, Playwright, backend, infrastructure, schema, or AWS changes/checks were run.

## Irreversible deletion confirmations (7 December 2026)

- Added a shared compact DeleteDialog for dashboard/editor documents, brand presets, archived PDFs, and original attachments. Each names its target, explains the effect, warns that deletion cannot be undone, and requires an explicit destructive button click. Existing delete API operations and document attachment-hiding behavior are preserved.
- Confirmation uses a native modal alertdialog with labelled title and description, Cancel-first focus, Escape/cancel dismissal, focus restoration, busy dismissal lock, and duplicate-click protection. Corrected shared dialog trigger capture before autofocus and isolated nested-dialog cancellation/Tab handling. Failures retain the target and support retry.
- Added theme-variable styling, visible focus rings, 46px action targets, wrapping long names, and a compact responsive width. Accessibility reference: https://www.w3.org/WAI/ARIA/apg/patterns/alertdialog/ . No browser/Playwright visual verification was run under the current task restrictions.
- Final verification: npm.cmd run typecheck passed. npm.cmd test -- --watchAll=false --runInBand passed 132 tests across 22 suites, including cancel, confirm, pending lock, focus restoration, preset retry, and original/PDF deletion tests. An initial focus-restoration regression test failed; the implementation was corrected and the complete suite rerun successfully. No build, backend, infrastructure, schema, or AWS changes/checks were performed.

## Saved company client deletion (7 December 2026)

- Clarified the requested action: deleting a client directory entry, rather than clearing the recipient name or deleting documents. Added Delete client beside every Saved Company Clients entry, with the shared confirmation dialog naming the client and explaining the scope. Existing bills and their recipient data remain unchanged.
- Upgraded the owner-scoped browser-local directory storage to an atomic entries/deletedKeys envelope while reading legacy contact arrays. Deletion removes saved contact data and excludes the normalized company key from bill-derived suggestions, client selectors, and card shortcuts across reloads. Explicit Save client or new-company creation can re-add it. Existing bill numbering history is retained. Changes synchronize across open tabs on this browser through the existing storage event; this does not introduce cross-device persistence.
- Added tests for confirmation/cancel, reload and selector exclusion, saved and bill-only client removal, owner isolation, legacy storage, re-addition/number history, and failed-write safety/retry. Typecheck passed. Full Jest passed 137 tests across 22 suites. Corrected an async test wait and reran the two affected suites: 11 tests passed without React act warnings. No build, Playwright, backend, infrastructure, schema, or AWS changes/checks were performed.

## Readable editor, Home navigation, and 190-minute sessions (7 December 2026)

- Increased editor accordion padding and summary typography while retaining all exact summary labels. Editor inputs use 16px text and larger labels. Sortable item cards alternate blue/green theme-aware surface and border tints, left accent bars, and pill legends; exact Item N legend text and existing drag/reorder behavior are preserved.
- Added a single Home link in the shared app header for desktop/mobile and overrode the legacy mobile nav-hiding rule. Removed duplicate Drafts/Archived sidebar links while retaining All documents and Dashboard status tabs/URLs. Updated Playwright assertions to use Dashboard tabs and cover Home/320px width; Playwright was not run.
- Cognito pool/users now use localStorage, with one-time migration of legacy tab tokens. Successful authentication records a fixed 190-minute deadline; refresh and reload do not extend it. Legacy sessions inherit JWT auth_time. getSession coalesces concurrent requests, proactively refreshes within five minutes of expiry, and clears stored authentication only upon the deadline or terminal Cognito rejection. Explicit sign-out clears local and legacy session credentials and preserves active-tenant-only draft cleanup.
- The provider checks each minute, at the deadline, and on visible/focus/online wake events. Network failures retain the current session; a stalled refresh cannot postpone expiry. Event listeners/timers are cleaned up. References: https://developer.mozilla.org/en-US/docs/Web/API/Page_Visibility_API and https://www.w3.org/WAI/ARIA/apg/patterns/accordion/ .
- Final npm.cmd run typecheck passed. npm.cmd test -- --watchAll=false --runInBand passed 150 tests across 22 suites. A new sign-out test initially timed out because CRA resets mock implementations; its callback setup was corrected before the successful full rerun. The final CSS-only Home visibility override was reviewed after those checks. Browser/contrast/overflow audits were not executed: no Playwright, frontend build, backend, infrastructure, schema, or AWS checks/changes were performed.

## Independent MSME Petitions register and migration tooling (7 December 2026)

- Implemented a separate /cases workspace with desktop register/mobile cards, filtered client/amount/recovery summaries, court/district/stage/priority filters, forgiving search and currency entry, dynamic hearing/order rows, quick hearing/stage editing, versioned deletion confirmation, CSV download and landscape print styling. Added sidebar/mobile navigation. User-facing backup choices use Download Backup File (ZIP), Restore from Backup File, Add missing cases only, and Overwrite matching cases.
- Added strict independent Pydantic/Zod case contracts, paired synthetic parity fixture, and seven authenticated case/backup routes under /api/msmepetitions. Ownership derives solely from require_owner and USER#sub / CASE#id. Updates/deletes reject stale versions; backup restore binds to the current target owner, with conditional transactions capped at 100 keys, existing 320 KiB/item and request/transaction byte limits. Replace overwrites matching IDs and preserves unrelated records; large restores are explicitly multiple atomic parts, with partial-progress reporting.
- ZIP backup uses existing fflate/SHA-256, strict schema/duplicate/path/expansion checks, 16 MiB expanded archive limit and 10,000 cases. It is private portable data, not encrypted or signed. No real client, party, district, notice or monetary records from the supplied table were embedded in source or tests.
- Added separate parameterized us-east-1 SAM template with on-demand DynamoDB, Python 3.13 Lambda, regional Cognito-authorized REST API, scoped transaction IAM (including ConditionCheckItem and no Scan), and short-retention logs. No original invoice SAM resources/handlers/contracts were changed. Local dispatch composes case routes separately; Workspace.routes remains exactly 42 invoice routes.
- Added guarded build, Linux verifier, deploy and read-only smoke scripts plus migrate-account.ps1 and account-migration-guide.md. Migration defaults to a plan with no AWS calls; execution requires explicit approval and existing non-root Free-plan/credit verification. It supports a supplied target public Cognito client or opt-in new pool, builds/verifies both application artifact sets, deploys both reviewed stacks, prints private Netlify configuration and documents the two user ZIP restores. The source account is never deleted. Existing InvoiceLedger ZIP restore limits (99 metadata records / 2 MiB) remain unchanged and are called out before migration. Generated case artifacts stay in the existing .invoice-ledger-artifacts/msmepetitions directory; no new top-level folders or dependencies remain.
- Final verification: backend/.venv/Scripts/python.exe -m pytest -q passed 80 tests (one existing legacy Starlette/httpx deprecation warning). SAM validate --lint passed for the new template. Original nine function ZIPs/shared Linux layer/42 routes and the new MSME Lambda/layer were built and verified. All four new PowerShell scripts parsed successfully. Frontend typecheck passed. Full Jest passed 162 tests across 27 suites with --watchAll=false --runInBand. A narrow existing auth-provider deadline timer guard was hardened after the larger test run exposed an undefined mocked deadline being treated as a zero-delay timer.
- SHA-256 comparison confirmed all protected invoice UI/model files and infrastructure/template.yaml stayed unchanged. No frontend production build, Playwright/visual/contrast audit, live AWS calls, deployment, real-record seeding, or production migration was performed. Production use requires deploying the separate stack and configuring REACT_APP_MSME_PETITIONS_BASE_URL; local development stays on the existing loopback proxy.


## Separate MSME backend deployment (7 December 2026)

- Executed the owner's explicit approval to deploy only msmepetitions-stack in us-east-1 using the ddg profile. Verified non-root identity, an active Free plan with positive unexpired credits, and a match between the ignored private Cognito configuration and the verified account. No Cognito resources were created or changed.
- Ran msmepetitions-build-lambda.ps1 successfully; Linux x86-64 layer and function verification passed. SAM lint passed. Deployed through msmepetitions-deploy.ps1 using ResolveS3 and the approved Netlify frontend origin. Stack status: CREATE_COMPLETE.
- Ran the read-only smoke script: anonymous access blocked. Independently verified anonymous GET status 401, OPTIONS status 200, exact allowed origin https://mybillers.netlify.app, GET/Authorization preflight support, and CORS on the authentication error. No authenticated user token was supplied and no case data was created or changed.
- Compared the pre/post existing InvoiceLedger stack status, timestamps, parameters and outputs; unchanged. Verified all frontend/src source checksums unchanged. No InvoiceLedger stack deployment, frontend source change, or npm production build was performed.
- The deployed MsmepetitionsApiUrl was returned privately to the owner for Netlify REACT_APP_MSME_PETITIONS_BASE_URL. No account IDs, Cognito IDs, tokens, or live API URLs are recorded here. Verification completed at 2026-12-07T13:52:43.436Z.


## MSME Petitions localhost configuration (7 December 2026)

- Added the deployed MSME API URL to the ignored frontend/.env.production.local. Privately verified it matches the deployed stack output and all other existing environment values remain unchanged. No live URL or Cognito values are written here or hardcoded into source.
- Hosted localhost startup now loads and validates the optional MSME setting before CRA starts. Case requests use a dedicated same-origin development proxy before the existing invoice catch-all route. The existing local-origin guard remains first; only the forwarded MSME Origin header is removed for the server-to-server hop, while Cognito ID-token authorization is retained. Production direct API routing and explicit loopback-only development are preserved.
- Typecheck passed. Focused localhost/case API Jest verification passed 7 tests across 2 suites, covering environment loading, correct separate targets, origin protection, retained invoice/local routes and token forwarding. No frontend production build, backend code change, AWS call, or stack modification was performed.
- The running localhost development process must be restarted with npm.cmd start to pick up startup-script and environment changes. No user-owned running process was terminated or restarted automatically.

## MSME live readiness recheck before Netlify publication (7 December 2026)

- Rechecked the deployed separate stack: CREATE_COMPLETE, anonymous API access rejected with 401, and Netlify-origin CORS/preflight verified. Existing InvoiceLedger stack snapshot remains unchanged.
- Confirmed the Python 3.13 Lambda is Active with Successful update status and its configured browser client matches the private deployment configuration. Direct read-only runtime probes rejected missing identity (401) and successfully queried an empty synthetic tenant partition (200), verifying deployed imports, environment and DynamoDB read access. No user records or resources were created or changed.
- These probes do not claim a real-user browser create/edit/restore workflow has been exercised. That remains a post-publication check on the configured main Netlify origin. No frontend build or redeployment was performed during this readiness recheck. No account IDs, Cognito IDs, tokens or API URLs are recorded here.

## Client-first petitions, printed summary, and mobile navigation (7 December 2026)

- MSME Petitions now begins with Select a client... and a plain-English client chooser. Case rows, mobile cards and summary totals stay hidden until a named Client or explicit All Clients (__ALL__) is selected. The filtering helper distinguishes unselected from All Clients. Clear filters restores the initial chooser. Saving a new petition with no client selected selects its saved client and clears other filters so the new case is immediately visible.
- The Interest · INR summary card stays visible on screen and has a print-only exclusion class. Printed case-kpis uses six equal columns with no empty interest-card track. This request changes the summary card only: case table amounts/Int. and financial calculations are preserved.
- Added a <=900px navigation toggle with aria-expanded/controls and an accessible native modal drawer reusing Dialog focus containment, Escape and focus restoration. Drawer includes Create a document, All documents, MSME Petitions, My Default Profile and Backup & restore. It closes on backdrop click, link navigation, desktop resizing and before opening the profile modal. Background scrolling is restored on close/unmount. Desktop sidebar and existing header shortcuts remain available in their intended layouts.
- Reviewed Dashboard/Editor layout rules and polished 320/390px phone and 768px tablet styles: wrapping toolbars, constrained flex/grid children, single-column forms/dialog fields, larger icon/checkbox/button touch areas, and long-name wrapping. No global overflow-x hiding was used to conceal layout problems. Drawer, content and focus rings use existing light/dark/system theme variables.
- npm.cmd run typecheck passed. npm.cmd test -- --watchAll=false --runInBand passed 178 tests across 29 suites, including initial/specific/all client selection, new-petition selection, modal menu actions, cancellation, backdrop dismissal, focus restoration and resize cleanup. Targeted git diff --check passed. No backend/infrastructure files changed, no AWS operations ran, and no frontend build ran. Verification was limited to source review/typecheck/Jest as requested; actual browser scrollWidth at 320/390/768px, print rendering and a contrast audit were not measured.

## Decluttered mobile shell and petition overview (7 December 2026)

- Reworked the <=900px header into one compact row: navigation menu, InvoiceLedger brand and accessible Home icon. Removed redundant mobile header links/profile/account rows; Theme and Sign out now remain available inside the existing navigation drawer with My Default Profile and the full navigation. Desktop theme/account controls remain unchanged in function. Theme-change failures render inside the drawer rather than behind its modal backdrop, with one dismissible announcement.
- MSME Petitions now keeps New petition as its clear primary mobile action beside More. Refresh, Backup & restore, spreadsheet download and Print register remain in the desktop toolbar and are available in an accessible mobile action sheet. Deferred actions run only after the sheet closes, so print excludes the sheet and backup opens with correct modal sequencing. Deferred action errors remain actionable.
- Mobile summary layout now has three compact count cards followed by four monetary cards in balanced pairs. Total gets a restrained theme-aware emphasis; Recovered no longer leaves an orphan half-row. Improved card spacing, typography and mobile action-sheet sizing. Print rules reset mobile spans and retain the screen-only interest summary behavior. Financial values/calculations and client-first selection behavior are unchanged.
- Verification: npm.cmd run typecheck passed. Full Jest with --watchAll=false --runInBand passed 182 tests across 29 suites, including preserved mobile actions, close-before-print behavior, account controls and visible theme-error feedback. Targeted git diff --check passed; backend/infrastructure diff is empty. No frontend build, AWS call or backend/infrastructure change was performed.
- Visual verification was attempted via the computer-use skill and browser helper, but both helpers failed to start with invalid-directory error 267, including a retry after kernel reset. No browser UI actions or visual measurements were completed. The floating Powered by Netlify badge in the supplied image belongs to the hosting toolbar; app source does not manage that host setting. The owner must publish a new frontend bundle to see these source changes on Netlify.

## Mobile Print action and clearer petition cards (7 December 2026)

- On screens up to 900px, Print register is the main action beside More; New petition is inside More. Desktop toolbar actions retain their layout and behavior. Creation still waits for the action dialog to close before opening the form. Print remains disabled until cases are selected and loaded.
- Reorganized mobile petition cards into labeled client/opposite-party sections, a paired court/district and filing/notice-date layout, a full-width notice number, expandable hearing history, and a two-column amount summary. Edit and Hearing / Stage have equal-width touch targets; Delete occupies its own row and retains the existing confirmation. Existing theme colors and focus rings are reused. Desktop table, print layout, amounts and data operations are unchanged.
- Verification: npm.cmd run typecheck passed. npm.cmd test -- --watchAll=false --runInBand passed 183 tests across 29 suites. Tests cover the primary Print control, creation through More, preserved backup action sequencing and mobile card contents. Targeted git diff --check passed. No frontend build or Playwright was run; no backend/infrastructure files changed and no AWS operation ran. Browser rendering and measured mobile overflow were not visually verified; the preview helper previously failed to start in this chat.

## Client-facing MSME printed register on desktop and mobile (7 December 2026)

- Added a print-only client report heading with selected client/All Clients, preparation date, petition count, currency and active search/court/district/stage/priority filters. beforeprint updates the date synchronously, including when a tab has been left open overnight. Screen toolbar and mobile card layout remain unchanged.
- Introduced an isolated named A3 landscape page style, refined navy/grey typography, a compact six-card summary, purpose-sized table columns, subtle alternating rows, clearer financial alignment and print-only Stage labeling. Interest summary remains excluded from print; the existing Int. table column and every financial calculation are preserved. Column headings repeat across pages, rows avoid splitting when they fit, and supported print engines display Page N of M and a report footer.
- Reviewed the supplied PDF by rendering it with Poppler. Generated synthetic static previews from the actual CaseRegister markup, model and stylesheet using Chrome headless (no frontend build and no Playwright). Visually inspected all pages of a seven-record desktop report (two pages) and a 24-record report at a 390px window with dark theme (three pages), including long party names, five hearings, page breaks and repeated headings. No clipped fields or missing records were observed in those samples. This was desktop Chromium with a phone-sized window, not a physical Android print-service test. Page margin counters depend on browser support. Preview data and artifacts remain outside the repository; no real client data was added to source/tests.
- Final verification: npm.cmd run typecheck passed. npm.cmd test -- --watchAll=false --runInBand passed 185 tests across 29 suites, including report scope, single/all-client counts, empty results and next-day beforeprint date refresh. Targeted git diff --check passed. backend/infrastructure diff is empty. No production frontend build, Playwright, backend check or AWS operation ran.

## Prevent trailing blank print sheet (7 December 2026)

- The reported screenshot shows a landscape report followed by a blank portrait sheet. The previous named page applied only to the inner register, while the outer workspace retained screen flex layout. Print now applies the same named report page to html/body/root/workspace/content, resets their height constraints, uses block flow and hides non-report shell content and external body overlays. The changes are print-only and scoped to pages containing the case register; report data, screen layout and other workspaces are untouched.
- Extended the synthetic preview harness outside the repository to include the actual Workspace markup, root, preflight stylesheet, navigation and footer. Printed with normal browser headers enabled at desktop and phone-sized windows. pypdf verified a one-page short report and a three-page long report, with A3 landscape dimensions and synthetic case text on every page. Inspected the short page and final long-report page as PNGs: no empty trailing sheet or clipping. The exact reported blank-page condition did not reproduce in headless Chromium before the correction either; these checks validate the full-wrapper output after correcting the page-format boundary, rather than demonstrating an exact before/after reproduction. Physical Android printing was not tested.
- npm.cmd run typecheck passed. npm.cmd test -- --watchAll=false --runInBand passed 185 tests across 29 suites. Targeted git diff --check passed. No build, Playwright, backend/infrastructure change or AWS operation was performed. Close an already-open print preview and refresh the app before reopening Print register to load the corrected CSS.

## Independent MSME Recovery register (7 December 2026)

- Added /recoveries and a MSME Recovery navigation item immediately below MSME Petitions in the shared desktop sidebar/mobile drawer. Existing navigation, drawer dismissal/focus handling, Documents, invoice editor, profiles and /cases stay intact. Recovery starts with no selected client; records/totals appear only after choosing a client or All Clients. Creating a recovery from the unselected state selects its client and clears unrelated filters.
- Added separate recovery UI/model/API/ZIP/form/register modules and synthetic tests. Supports standalone records, one-time prefill from a petition, up to 1,000 payment rows subject to item-size limits, optional dates, credited/excluded payments, plain status choices, search/filter/sort, deletion confirmation and optimistic update/delete conflicts. Petition prefill reads the existing API and never updates the petition or its recovered-amount field.
- Client remaining balance is due minus credited recoveries; overpayments are labeled. Unpaid balances and overpayments are summarized separately so one party does not offset another. Fees use exact scaled integers in the browser and Decimal on the server, two-place percentages, half-up rounding to one paisa, optional fee override, part payment and an explicit settled flag. Fee balances cannot go below zero. Schemas reject forged computed totals, duplicate IDs, invalid dates, reserved backup IDs, unknown fields and coerced booleans/versions; shared synthetic fixtures verify contract parity.
- Client print/CSV defaults exclude all advocate fee fields. The explicit fee toggle includes office fields. CSV includes a UTF-8 BOM, quoted cells and formula escaping. Print uses the full root/workspace named-page setup, repeated column headings, page numbers and a light palette regardless of screen theme. Long payment histories can continue across pages without moving an entire party to an empty new page; individual payments stay together where possible.
- Added dedicated msmepetitions-recovery Lambda, shared msmerecoveries contract/operations, retained PAY_PER_REQUEST recovery table, scoped role/log group and seven authenticated REST routes in the separate MSME template. The original InvoiceLedger template/models are unchanged. Workspace.routes remains 42 invoice routes; seven petition routes and seven recovery routes are composed separately. Loopback recovery storage is independent. Hosted requests reuse the already-configured MSME base URL/proxy, with no extra environment value.
- Recovery ZIPs retain all private office fields and are separate from invoice/petition ZIPs. Strict manifest/checksum/path/size/record validation, confirmed merge/replace choices and conditional atomic batches reuse the existing storage safeguards. Up to 100 keys per transaction; large archives are multiple transactions, with honest partial-progress errors. Updated packaging, verification, deployment/smoke scripts and the three-backup migration runbook. No live account checks, smoke requests or AWS changes ran.

### Backend verification

- Full backend pytest: 100 passed, with one existing legacy FastAPI/Starlette httpx deprecation warning. Includes recovery math, undated and returned entries, fee override/settlement, forged totals, owner isolation, auth/CORS, version conflicts, pagination, backup merge/replace/rebinding, concurrent restore rollback, item-size limits and loopback route/table isolation.

### Frontend verification

- npm.cmd run typecheck passed. Full npm.cmd test -- --watchAll=false --runInBand passed 209 tests across 35 suites. Includes the new module, archive/API safety, client-first view, fee-copy controls, petition prefill, conflicts, confirmation and recovery drawer navigation.

### Infrastructure and package verification

- sam validate --lint passed for infrastructure/msmepetitions-template.yaml and the unchanged infrastructure/template.yaml. PowerShell parsing passed for all four modified scripts. The build script produced Linux x86-64 packages; after final backend validation refinements, refreshed the project source files in the already-built Linux layer and reran packaging/verification. Common layer, case function and recovery function all verified against current sources and Linux ELF binaries. Existing invoice artifact verification confirmed nine functions and the original 42 routes during the build. No frontend build or Playwright ran.

### Layout and print verification

- Used actual React register/form and Workspace markup with synthetic data and the real stylesheets in isolated Chromium fixtures, without a production build or network account access. At 320/390/768px iframe viewport widths, expanded recovery histories, light/dark themes and the form had no horizontal overflow (scrollWidth <= viewport width). These are static layout checks; interaction is covered by Jest, not a physical Android device.
- Rendered and visually inspected all pages of client and dark-theme office PDF samples, each three A3 landscape pages, including 12 payments on one party. Programmatic PDF text checks confirmed fee headings/office labels are absent from every client page, present in the office copy, and each page contains payment content. Corrected dark inherited surfaces and long-history pagination during this review. All preview data/artifacts remain outside source control.
- Deployment remains outstanding by instruction: hosted Recovery requires deployment of the updated separate MSME stack and publication of the frontend by the owner. Existing live stacks, account data and environment files were not changed. Source recovery data from the supplied table was not imported or embedded.

## Approved MSME Petitions + Recovery deployment (7 December 2026)

- After the owner approved the reviewed SAM changeset, reverified the authenticated non-root session, active unexpired Free plan and positive remaining credits in us-east-1. Rechecked that the available changeset resource actions matched the previously reviewed list and contained no data-table deletion/replacement. Executed that exact changeset for msmepetitions-stack without generating a different deployment plan. Stack reached UPDATE_COMPLETE.
- Build preparation ran scripts/msmepetitions-build-lambda.ps1 and the Linux verifier: common layer, Petitions function and Recovery function matched current sources and Linux x86-64 binaries. SAM lint passed for the separate MSME template. Private Cognito configuration matched the existing stack and was never printed or committed. Existing pool/client were reused; no Cognito changes were made.
- The deployment added the isolated Recovery table/function/role/log group and seven API permissions, updated the MSME API/stage and Petitions function, and swapped the shared layer/API deployment. No records were imported, created, edited or deleted by the verification.
- Ran scripts/msmepetitions-smoke.ps1 read-only against the deployed stack with the approved Netlify origin. The first Recovery preflight briefly returned Missing Authentication Token immediately after stack completion. Read-only inspection found the expected routes and stage deployment, and retry passed without further infrastructure mutation. Final explicit HTTP checks: Petitions and Recovery anonymous GET both 401; OPTIONS both 200 with the exact approved Netlify Access-Control-Allow-Origin. No ID token was supplied, so an authenticated tenant listing/CRUD smoke was not performed.
- Read-only readiness checks: both Lambda functions Active / Successful on Python 3.13, correct app-client configuration, and correct separate ACTIVE PAY_PER_REQUEST tables. The three pre-existing InvoiceLedger stacks retain their exact pre-deployment statuses and update timestamps. infrastructure/template.yaml retains its pre-deployment SHA-256 hash. No main InvoiceLedger deployment or data operation ran.
- Retrieved the deployed MsmepetitionsApiUrl output for the owner to use as REACT_APP_MSME_PETITIONS_BASE_URL. The URL is provided in chat rather than committed here. No frontend source/environment changes, npm build, Playwright or unrelated test suites ran during deployment.


## NyayDesk domain migration (7 December 2026)

- Owner authorized changing the website origin to https://nyaydesk.netlify.app. Updated both infrastructure origin defaults, MSME deployment/smoke defaults, the account-migration script default and migration guide. Historical verification entries retain their original domain.
- Initial AWS session was expired; the owner completed private login. Reverified non-root authentication, active unexpired Free plan and positive remaining credits in us-east-1 before executing the reviewed changesets.
- Updated invoice-ledger-stack using its existing deployed template and prior parameter values, changing only InvoiceLedgerNetlifyOrigin. Updated msmepetitions-stack using its existing packaged template/artifacts, changing FrontendOrigin and enabling AlwaysDeploy for the API so the changed preflight configuration is published. The repository MSME template now enables AlwaysDeploy for future origin changes too.
- Reviewed processed-template comparisons and changesets before execution. The main stack's IAM role entry was an indirect dependency on the bucket ARN; the policy content was unchanged. No table deletion/replacement, Cognito change, application artifact rebuild or client data operation ran. Both stacks reached UPDATE_COMPLETE, with all existing stack outputs unchanged.
- Verification: both SAM templates passed lint; the three edited PowerShell scripts parsed; git diff whitespace checks passed. The original Bills smoke passed all 42 REST routes, Cognito authorization and existing CloudFront-origin checks. New-origin Bills preflight returned 204 with the exact allowed origin; Petitions and Recovery preflights returned 200 with the exact allowed origin after propagation. Anonymous GETs remained blocked for all three endpoints. The private file/branding bucket's CORS allows the new domain. The MSME smoke script passed for both resources using the new origin.
- https://nyaydesk.netlify.app returned HTTP 200 with the NyayDesk browser title. API URLs and Cognito configuration remain unchanged, so no frontend environment-value change was needed. No npm build, frontend source change, unrelated test sweep or authenticated client-data CRUD check ran.
- Browser-local sessions, unsaved drafts and locally saved client entries are tied to the old website origin and do not automatically transfer. AWS-persisted records were retained.
