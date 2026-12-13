Current release checkpoint: Cloud cutover completed on 13 December 2026. Both existing stacks are UPDATE_COMPLETE: 48 invoice and 14 MSME Node.js 24 operations, no shared layers. All three table backups remain available. TTL on expiresAt is ENABLED. Invoice live checks passed 16 trusted-IAM synthetic handler calls (bill versions, 30-day Trash restore/permanent deletion, heading persistence, signed avatar upload/download/removal), 111 preflights across the approved origins, and readable unauthorized gateway responses. MSME previously passed 10 synthetic calls and 24 preflights. Synthetic rows and files were cleaned; no real client records were edited. Trash/profile/column-label flags are enabled in the single ignored local frontend/.env, and the localhost development server was restarted. Valid signed-in browser verification remains distinct from the trusted-IAM handler checks. The owner still performs production frontend build/publication and supplies the same flags in hosting.

The implementation details and earlier release procedure below are retained for reference; this checkpoint supersedes earlier pending-cutover statements.

# NyayDesk architecture

Local source now implements 62 independently deployed Node.js 24 ESM operations. Production has not yet been cut over. Current CORS behavior is maintained in the SAM templates and backend/src/http.mjs.

The CRA React/TypeScript client uses Ant Design 5, Headless UI, Heroicons, Tailwind 3 utilities and CSS tokens. BrowserRouter retains older hash bookmarks and Netlify has an SPA fallback. The AWS template also includes CloudFront fallback. The owner runs the production frontend build.

The shell is responsive from 320 CSS pixels through desktop widths. Container queries decide when the bill editor can show two panes. Registers use mobile cards and internally scrollable desktop tables. Dialog bodies scroll while their controls stay reachable. PDF preview areas accept keyboard focus. Light, Dark and System preferences apply before the main application loads.

The frontend service layer separates HTTP/endpoint resolution, signed files and each domain. API requests carry a Cognito ID token. Signed S3 requests carry no API Authorization header. One ignored frontend/.env configures the existing pool/client and the two regional APIs. See backend/routes.json.

Backend source modules:
- http.mjs validates REST v1 events, allowed origins, verified ID-token claims, request bodies and record identifiers.
- aws.mjs implements the DynamoDB JSON envelope, version/prior conditions, atomic transactions and create-only SHA-256 S3 transfers.
- records.mjs implements bills, presets, settings, revisions and 30-day Trash.
- files.mjs implements saved images, original documents and archived PDF exports.
- registers.mjs implements petitions and recoveries using the matching frontend Zod contracts and exact scaled-decimal calculations.
- imports.mjs and extract-worker.mjs implement bounded text/PDF/DOCX review and exact original attachment. Parsing runs in a separate process with an eight-second deadline and a 160 MiB JavaScript heap limit. Input is limited to 2 MiB, extracted text to 70,000 characters, PDFs to 35 pages, decoded streams to 4 MiB and total expansion to 12 MiB.
- backup.mjs implements manifest/collections, staged files, dependency validation, immutable revisions and atomic restore, plus attachment maintenance that respects recoverable Trash.
- profile.mjs stores a separately versioned account avatar.

Ownership always comes from verified Cognito ID-token claims. Storage retains PK USER#<sub>, the existing SK prefixes, string data JSON and numeric version. Compare-and-swap keeps the original serialized JSON bytes when reading older Python records. Object keys remain under users/<sub>/. Restores enforce 100 distinct transaction keys, 320 KiB per record and a 4 MiB transaction allowance with reserved overhead.

Edit backend/src, then run backend/package-handlers.mjs. Each operation has a readable generated entry.mjs and a self-contained index.mjs with bundled dependencies. Document import folders also contain their isolated parser and pinned PDF resources. There are no deployed Lambda layers or shared runtime filesystem dependencies.

The existing main and MSME stacks, retained tables, buckets, Cognito parameters and API addresses are preserved. backend/generate-templates.mjs maintains the infrastructure templates and writes equivalent path-adjusted templates in backend/. Legacy Python code is retained only as a historical rollback reference.

Register PDFs use A4 landscape tables with repeated headers, wrapped continuation cells and client/office fee separation. Optional built-in columnLabels travels through snapshots, presets, revisions and backups; frontend/backend contracts match. ReadableFields keeps long field values visible, contextual accordion controls avoid empty toolbars, and the action rail reserves layout space. The preloader and solid sidebar states use the restored navy/royal-blue identity.

Retired runtime/source archives were deleted with explicit owner approval; active smoke checks use standard npm start.
