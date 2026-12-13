Current release checkpoint: Cloud cutover completed on 13 December 2026. Both existing stacks are UPDATE_COMPLETE: 48 invoice and 14 MSME Node.js 24 operations, no shared layers. All three table backups remain available. TTL on expiresAt is ENABLED. Invoice live checks passed 16 trusted-IAM synthetic handler calls (bill versions, 30-day Trash restore/permanent deletion, heading persistence, signed avatar upload/download/removal), 111 preflights across the approved origins, and readable unauthorized gateway responses. MSME previously passed 10 synthetic calls and 24 preflights. Synthetic rows and files were cleaned; no real client records were edited. Trash/profile/column-label flags are enabled in the single ignored local frontend/.env, and the localhost development server was restarted. Valid signed-in browser verification remains distinct from the trusted-IAM handler checks. The owner still performs production frontend build/publication and supplies the same flags in hosting.

The implementation details and earlier release procedure below are retained for reference; this checkpoint supersedes earlier pending-cutover statements.

# NyayDesk frontend map

The client is CRA 5, React 19 and TypeScript. It uses Ant Design 5, Headless UI, Heroicons, Tailwind utilities and CSS tokens with Light/Dark/System themes. The external theme-init script applies the preference before paint. The atmospheric navy boot screen and loading screen use the same royal-blue scales identity.

## Configuration and routes

Exactly one application environment file is supported: ignored frontend/.env. Use REACT_APP_UserPoolId, REACT_APP_ClientId, both API base URLs, INLINE_RUNTIME_CHUNK=false and the 62 explicit endpoint variables in ../backend/routes.json. No local-memory API, storage proxy or auth bypass participates in npm start. Signed S3 calls carry no API Authorization header.

BrowserRouter supports direct routes and redirects old hash bookmarks. Netlify has a fallback; the matching CloudFront fallback awaits the approved backend cutover. Keep REACT_APP_TRASH_ENABLED, REACT_APP_PROFILE_ENABLED and REACT_APP_COLUMN_LABELS_ENABLED false until the Node routes/contracts pass cloud verification. The old handlers do not accept the new optional label field.

## Files to edit

App.tsx, routes/, loginAuth/ and landingpage.tsx own entry/authentication. Workspace.tsx and navbar/NavigationDrawer.tsx own the desktop sidebar and mobile drawer. features/ owns theme, account modal, avatar, notifications and readable field values. The unused duplicate ellipsis menu was deleted.

services/apiClient.ts owns validated endpoint joining, Cognito ID-token requests and pagination. files.ts owns signed transfers. Domain APIs have one implementation each; api.ts keeps stable re-exports.

invoices/ contains the dashboard, editor, profile, saved clients, backups, imports, revisions, exports, originals, preview and six PDF templates. Editor tabs are Content, Design, Fields & columns, Branding and Checks. Content uses Bill entries; column controls and optional heading overrides are together. Optional overrides are shared with backend contracts and persist through presets/revisions/backups.

cases/, recoveries/ and reports/ own registers, forms, payments and client-safe reporting. registers/ owns shared date periods, options, actual PDF preview and A4 landscape tabular generation. Preview, download and print reuse the same generated Blob. Client recovery copies exclude office fees.

styles/studio.css supplies the responsive shell, compact spacing, solid sidebar states, protected bottom action rail and full-value wrapping. ReadableFields expands textareas and shows wrapped full values when a native input/select is too short; passwords are excluded. Mobile cards place selection at the leading edge. Desktop tables keep their own horizontal scroll region.

## Verification

Run npm.cmd run typecheck and focused one-shot Jest tests. The active playwright.config.ts selects cloud-smoke/ and starts standard npm start on an isolated port. Every external request is blocked in these anonymous smoke tests. scripts/check-pages.cjs uses synthetic records and intercepts external requests for short layout/dialog/accessibility/PDF checks.

The owner explicitly approved deleting the retired Python-server Playwright configuration and inactive archives. Active Jest and cloud-smoke verification remains. Do not run a production frontend build for this task.

See ../docs/nyaydesk-upgrade.md for the complete requirement status and ../docs/invoice-ledger-deployment.md for the approval-gated release.
