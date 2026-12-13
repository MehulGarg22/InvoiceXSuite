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


### Editor layout and hosting badge — 13 December 2026
The editor uses an independently scrolling form with fixed section navigation, top-aligned PDF preview, compact controls and floating right-aligned Save/Export actions. Mobile uses Editor/Preview tabs. Netlify's injected nl-badge-frame is measured on insertion and resize; the shared viewport, sidebar, dialogs and floating actions reserve its height, and reclaim space when removed. The badge itself is unchanged. Disable hosting branding through Netlify Project configuration > General > Powered by Netlify badge when the plan permits; no redeploy is needed for that hosting setting. See https://docs.netlify.com/manage/projects/powered-by-netlify-badge/. Owner still builds and publishes frontend changes.

Compact chrome follow-up (13 December 2026): removed the editor Documents link and introductory heading/copy. Shared page headings, filters, report cards and toolbar spacing are reduced; fine-pointer desktop toolbar controls use 36px targets while touch controls retain their existing 44px minimums. Editor section navigation stays outside the form scroller. Existing measured hosting-badge clearance still applies to floating actions.

Header follow-up (13 December 2026): removed repetitive page descriptions and the bill template subtitle; retained save status. Desktop account avatar now opens a keyboard-accessible menu for My account and My Default Profile. Home, theme and Sign out retain their behavior; mobile Chamber Settings still exposes account/default profile controls.

Dashboard/header follow-up (13 December 2026): appearance dropdown moved into the avatar account panel, which uses an accessible popover for buttons and native select controls. Home and Sign out remain outside. Removed dashboard intro and keyboard-shortcut help copy while preserving shortcut handlers. Bill search now has a visible label and a responsive company/date/sort/view filter grid. Overview cards and recovery filters have reduced spacing; privacy guidance and fee opt-in behavior remain.

Bill-entry follow-up (13 December 2026): empty bills display an initial editable entry without mutating persisted snapshots on open. First entry edits commit the row; add/remove/reorder remain available, and removing the final saved row leaves an empty form. Collapse/Expand moved to a keyboard-accessible Sections menu alongside the fixed editor tabs. Checks remains available for missing data, money/date mismatches, contrast and blank PDF-page diagnostics.

Editor status alignment (13 December 2026): save state now sits beside the document-status badge in a shared wrapping group; live saving, offline and conflict messages remain intact.

Permanent Netlify clearance (13 December 2026): hosted pages reserve at least 96px before badge injection, plus the existing 16px/safe-area action gap. Larger frames increase the clearance; temporary frame removal no longer drops the action buttons into the badge area. Detection covers netlify.app hostnames and public hosting script markers on custom domains. Live public CSS main.2317cff7.css was checked and lacked the badge protection and compact avatar/Sections styles; the owner must build and publish the current frontend to update that deployment.

Feature headings (13 December 2026): placed the decorative advocate scales icon beside Bills & Invoices, MSME Petitions, MSME Recovery and Client Reports titles. Removed the superseded hidden eyebrow labels; accessible heading text remains unchanged.

Client Reports scrolling (13 December 2026): setup and report options now have keyboard-focusable independent scroll regions beneath fixed card headings. The preview content scrolls below its fixed toolbar/privacy notice/tabs. Wide layouts fill the available viewport with download controls in a separate bottom row; tablet/phone layouts stack bounded scrollable cards with normal page scrolling so every control stays reachable. Hosting badge clearance still reserves usable viewport space.

Advocate-band branding (13 December 2026): replaced the scales emblem across application branding, advocacy headings/navigation and loading states with an original advocate neck-band vector released under MIT in frontend/public/nyaydesk-icon-license.txt. Updated browser/installed-app icons and boot markup. User-uploaded letterhead logos and exported document branding remain unchanged. Removed the two redundant report-step descriptions requested by the owner.

Full-height shell correction (13 December 2026, supersedes earlier whole-viewport badge reservation): hosting clearance must never reduce the workspace/sidebar height, add padding to the auth entry, or shift/resize native dialogs. The shell remains 100dvh. studio.css is the single positioning source for fixed Editor/Petition/Recovery action pills; only these corner controls and local content-tail padding consume hosting clearance. Wide Client Reports keep the in-flow download action to the left of the badge corner. Retired full-width action rail and duplicate floating-position rules were removed from both stylesheets. Owner production build/publication remains separate.

Shell verification: npm run typecheck passed; isolated npm start compiled successfully (existing CRA dev-server deprecation notices remain). Synthetic browser checks passed all five workspace routes and auth at 1440, 1280, 768, 375 and 844x390, in normal and simulated badge modes. Key native dialogs were checked at 1440/375 for stable geometry when clearance changes. Final editor fields and register actions scroll clear of floating pills. Tablet report forms/options use a single column within each card, and the short-landscape PDF toolbar leaves its corner controls reachable. No production build or AWS mutations were performed.

Additional audit checks: account modal fits 1440x900, 375x852 and 844x390 without moving when badge clearance changes; its body scrolls within the viewport. Rechecked tablet/landscape report labels and the final editor inputs plus register action hit targets. All checks passed using synthetic fixtures.

Simplified fixed actions (13 December 2026, supersedes dynamic badge tracking): floating Save/Export and register actions use a fixed bottom offset of 96px plus the device safe-area inset. Removed the unused hostingBadge observer/bootstrap. No badge height is subtracted from the shell, sidebar, footer or dialogs. Bottom content padding is limited to the editor/register scrollers and flowing report controls; dashboard/auth keep their normal spacing.

Petition table (13 December 2026): Stage / Actions header and row cells now stick to the right edge of the table scroll container. The left client and optional selection columns retain their existing sticky behavior. Screen-only rules preserve mobile cards and print/PDF layout.

Petition terminology (13 December 2026): File No. is now consistent across the form, desktop register, mobile cards, search guidance, register PDF and client-report preview/PDF. Frontend and backend CSV headings already use File No. The persisted/API field remains noticeNumber for existing-record compatibility; Notice Date and notice-stage semantics are unchanged.
