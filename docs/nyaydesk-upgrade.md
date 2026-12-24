Current release checkpoint: Cloud cutover completed on 13 December 2026. Both existing stacks are UPDATE_COMPLETE: 48 invoice and 14 MSME Node.js 24 operations, no shared layers. All three table backups remain available. TTL on expiresAt is ENABLED. Invoice live checks passed 16 trusted-IAM synthetic handler calls (bill versions, 30-day Trash restore/permanent deletion, heading persistence, signed avatar upload/download/removal), 111 preflights across the approved origins, and readable unauthorized gateway responses. MSME previously passed 10 synthetic calls and 24 preflights. Synthetic rows and files were cleaned; no real client records were edited. Trash/profile/column-label flags are enabled in the single ignored local frontend/.env, and the localhost development server was restarted. Valid signed-in browser verification remains distinct from the trusted-IAM handler checks. The owner still performs production frontend build/publication and supplies the same flags in hosting.

The implementation details and earlier release procedure below are retained for reference; this checkpoint supersedes earlier pending-cutover statements.

# NyayDesk upgrade status - 13 December 2026

The read-only audit and local implementation phases are complete. All 62 Node.js 24 ESM operations are packaged locally. Both existing stacks now run the Node handlers. Future AWS changes still require explicit approval.

## Requirement status

[DONE] below means implemented and verified locally. It does not mean deployed or authenticated against production. Trash, avatars and new column headings remain gated off until their Node routes/contracts pass the approved cloud cutover.

| Requirement | Local status | Result | Exact file evidence |
|---|---|---|---|
| 2.1 | [DONE] | Flat structure and legacy retirement | backend/src/, backend/operations.json, frontend/src/services/, frontend/cloud-smoke/ |
| 2.2 | [DONE] | One ignored .env and explicit endpoint map | frontend/.env (ignored), backend/routes.json, scripts/invoice-ledger-upload-frontend.ps1 |
| 2.3 | [DONE] | Direct-cloud npm start | frontend/package.json, frontend/src/services/apiClient.ts, frontend/src/services/files.ts |
| 2.4 | [DONE] | ID-token session and CORS | backend/src/http.mjs, backend/session.test.mjs, both SAM templates, docs/invoice-ledger-handoff.md |
| 2.5 | [DONE] | 62 standalone Node operations and preserved storage | backend/package-handlers.mjs, backend/src/, backend/deploy-stack.ps1, backend/test/domain.test.mjs |
| 3.1 | [DONE] | 30-day Trash, restore and permanent delete | frontend/src/components/invoices/TrashDialog.tsx, backend/src/records.mjs, backend/src/backup.mjs |
| 3.2 | [DONE] | Optional petition selection | frontend/src/components/cases/CaseRegister.tsx, frontend/src/components/cases/CaseRegister.test.tsx |
| 3.3 | [DONE] | Fixed primary register/editor actions | frontend/src/styles/studio.css, CaseRegister.tsx, RecoveryRegister.tsx, Editor.tsx |
| 3.4 | [DONE] | Final generated PDF preview | frontend/src/components/registers/RegisterPrintDialog.tsx, frontend/src/components/invoices/preview.tsx |
| 3.5 | [DONE] | Bill/invoice choice moved to Design | frontend/src/components/invoices/Fields.tsx, frontend/src/components/invoices/Fields.test.tsx |
| 3.6 | [DONE] | Safe saved logo/signature/stamp removal | frontend/src/components/invoices/DeleteSavedImage.tsx, backend/src/files.mjs |
| 3.7 | [DONE] | Bill entries and separate column controls | frontend/src/components/invoices/Fields.tsx |
| 3.8 | [DONE] | Fields & columns and Branding tabs | frontend/src/components/invoices/Editor.tsx, frontend/src/components/invoices/Fields.tsx |
| 3.9 | [DONE] | Weekly/monthly/yearly statements | frontend/src/components/registers/period.ts, RegisterPrintDialog.tsx, period.test.ts |
| 3.10 | [DONE] | Optional name/Advocate/logo letterhead | frontend/src/components/registers/RegisterPrintDialog.tsx, RegisterPdf.tsx |
| 3.11 | [DONE] | Contextual Collapse/Expand all | frontend/src/components/invoices/AccordionActions.tsx, AccordionActions.test.tsx |
| 4.1 | [DONE] | A4 landscape tables, KPIs and repeating headers | frontend/src/components/registers/RegisterPdf.tsx, registerLayout.ts, registerLayout.test.ts |
| 4.2 | [DONE] | Editable optional built-in column headings | frontend/src/models/invoice.ts, frontend/src/components/invoices/pdf.tsx, Fields.tsx, backend/src/contracts.ts |
| 4.3 | [DONE] | Fully readable input/select/textarea values | frontend/src/components/features/ReadableFields.tsx, frontend/src/styles/studio.css |
| 4.4 | [DONE] | One home per navigation/action control | frontend/src/components/invoices/Workspace.tsx, frontend/src/components/navbar/NavigationDrawer.tsx, frontend/src/components/footer/footer.tsx |
| 4.5 | [DONE] | Compact layout and protected action space | frontend/src/styles/studio.css, frontend/src/components/invoices/Dashboard.tsx |
| 4.6 | [DONE] | Atmospheric preloader and solid blue sidebar | frontend/public/boot.css, frontend/public/index.html, frontend/src/components/invoices/LoadingScreen.tsx, frontend/src/styles/studio.css |
| 4.7 | [DONE] | Leading selection and Select All | frontend/src/components/cases/CaseRegister.tsx, frontend/src/styles/studio.css |
| 4.8 | [DONE] | Responsive themes/accessibility and retained features | frontend/src/components/features/theme.tsx, frontend/public/theme-init.js, frontend/scripts/check-pages.cjs, frontend/src/components/invoices/pdf.test.tsx |

## Decisions and behavior

The original pre-edit audit identified the portrait register regression, missing optional heading schema, clipped native field values, repeated navigation, whitespace and sidebar/preloader overrides. These are corrected while preserving existing wire formats and retained storage. CloudX reference projects were inspected read-only.

Register preview, download and print use the same generated PDF Blob. PDFs are A4 landscape with structured petition/recovery columns, summary KPIs, wrapped content, continuation rows, repeated headers and Page X of Y footers. Long fields continue instead of being clipped. Client recovery copies exclude office fee columns and KPIs; including them requires the existing explicit confirmation.

An empty petition selection prints all currently filtered rows. Only selected rows still visible under the filters are included otherwise. Desktop selection occupies the first column with an indeterminate Select All header; mobile selection has a leading 44px target.

Weeks run Monday to Sunday. Petitions use filing dates. Recovery periods include a petition date or payment in the period, show period payments, and label lifetime balances. Undated records remain available under All dates. Name, Advocate and logo are independently optional; missing saved details are explained before generation.

Optional columnLabels preserves legacy documents. Clearing/resetting an override restores the template's default heading. All six bill templates render overrides; revisions, presets, section copies and backups preserve them. Frontend and backend contract sources match. Keep REACT_APP_COLUMN_LABELS_ENABLED=false against the old strict backend.

The bill editor opens on the editable document. The toolbar opens Design, Fields & columns, Branding and Checks. Bill entries keeps secondary amounts, reordering and page breaks under each entry’s options. Inline text wraps on the document, and PDF preview displays the paginated export.

Saved image deletion archives the image from future choices while historical bills/revisions can still resolve it. Trash preserves bills for 30 days; restore increments the version. Logical expiry is exact while physical DynamoDB TTL removal is asynchronous. Maintenance protects recoverable attachments. Active-record ZIP backups exclude Trash; restore a trashed bill before including it in a backup.

The desktop sidebar and mobile drawer own navigation. Account/profile/theme actions have one location for each device. Domain backups are named Bill backups, Petition backups and Recovery backups. Primary New/Print and Save/Export actions occupy a protected bottom rail with reserved space. Sidebar hover is #1b3457 and active is #284575.

## Verification performed

- Final TypeScript typecheck and clean development compilation.
- 26 focused Node tests: all operation wrappers, CORS/ID claims, exact money, conditional versions, tenant isolation, immutable revisions, atomic restore limits, original bytes, saved assets, profile removal, bounded PDF/DOCX parsing, isolated deployed parser and optional heading parity.
- Latest four affected Jest suites: 55 passing tests, including heading edit/reset, six PDF templates, register pagination/privacy and print options. Earlier focused navigation, registers, clients, archive, reports and API suites also passed.
- Both SAM templates pass lint. All retained table/bucket identities and properties were compared with the existing checkout; only reviewed CORS/TTL changes are allowed.
- Synthetic Edge checks covered all five main routes at 320, 375, 430, 768, 844x390, 1024, 1280 and 1440 widths. Forms, backups, account/profile/import/status/history/export dialogs and authentication screens were checked at relevant mobile/desktop sizes. No document-level overflow was found.
- Mobile drawer Escape, backdrop dismissal and focus return passed. Axe reported zero WCAG A/AA violations across the five main dark-theme routes.
- Long native input values and expanding textareas were checked at 320 and 1440; the initial phone boot screen was inspected.
- Actual exported synthetic register PDFs have A4 landscape dimensions. All 12 repeated party/payment values were retained; multi-page renders and first/last pages were inspected. Synthetic fixtures remain ignored.
- The canonical Playwright smoke setup uses standard npm start. The owner subsequently approved deleting retired archives; active Jest, Node and cloud-smoke tests remain.

No frontend production build, legacy Python suite, frontend publication or full AWS cutover was run. Physical-device testing and authenticated Node gateway workflows remain release verification steps.

## Approval-gated release checklist

1. Review the private .invoice-ledger-artifacts/cloud-cutover/2026-12-13/plan.md and reviewed-plan.json. They capture both existing stacks, retained resources, parameters, rollback ZIPs and package/template hashes.
2. Obtain explicit approval for the exact backups, artifact uploads and in-place stack changes. Reverify non-root identity, active FREE plan, positive credits and us-east-1 immediately before changes.
3. Create and verify AVAILABLE backups of all three retained tables. Record their ARNs in the reviewed plan; do not import or rewrite client records.
4. Use backend/deploy-stack.ps1 for each existing stack. It verifies every package file and prepares change sets without execution. Inspect the actual change sets; stop on retained-storage/Cognito replacement, ownership-key changes or unexpected IAM changes.
5. Execute only reviewed changes. Replace grouped handlers with standalone Node operations, remove layer references, enable Trash TTL, preserve APIs/storage/Cognito and add SPA fallback.
6. Verify public OPTIONS, readable unauthenticated errors, authenticated ID-token sessions, signed S3 transfers and synthetic versions/revisions/register/backup/Trash/avatar/heading flows from each approved browser origin.
7. Only then enable REACT_APP_TRASH_ENABLED, REACT_APP_PROFILE_ENABLED and REACT_APP_COLUMN_LABELS_ENABLED in the single local environment and hosting configuration. Supply all endpoint variables.
8. The owner builds and publishes the frontend. Retain rollback code/templates until acceptance. If verification fails, pause deletion and preserve all stored data.

## Operation map

Each row is implemented locally. Cloud deployment of the complete map remains pending.

| Method | Path | Frontend variable | Independent package |
|---|---|---|---|
| GET | /api/session | REACT_APP_SESSION_GET | backend/session-get |
| GET | /api/invoices | REACT_APP_INVOICES_FETCH | backend/invoices-fetch |
| POST | /api/invoices | REACT_APP_INVOICES_POST | backend/invoices-post |
| GET | /api/invoices/{invoice_id} | REACT_APP_INVOICES_GET | backend/invoices-get |
| PUT | /api/invoices/{invoice_id} | REACT_APP_INVOICES_UPDATE | backend/invoices-update |
| DELETE | /api/invoices/{invoice_id} | REACT_APP_INVOICES_DELETE | backend/invoices-delete |
| POST | /api/invoices/{invoice_id}/duplicate | REACT_APP_INVOICES_DUPLICATE | backend/invoices-duplicate |
| POST | /api/invoices/{invoice_id}/copy-sections | REACT_APP_INVOICES_COPY_SECTIONS | backend/invoices-copy-sections |
| GET | /api/invoices/{invoice_id}/revisions | REACT_APP_REVISIONS_FETCH | backend/revisions-fetch |
| POST | /api/invoices/{invoice_id}/revisions | REACT_APP_REVISIONS_POST | backend/revisions-post |
| GET | /api/invoices/{invoice_id}/revisions/{revision_id} | REACT_APP_REVISIONS_GET | backend/revisions-get |
| POST | /api/invoices/{invoice_id}/revisions/{revision_id}/restore | REACT_APP_REVISIONS_RESTORE | backend/revisions-restore |
| GET | /api/assets | REACT_APP_ASSETS_FETCH | backend/assets-fetch |
| POST | /api/assets | REACT_APP_ASSETS_PRESIGNED_URL | backend/assets-presigned-url |
| POST | /api/assets/{asset_id}/complete | REACT_APP_ASSETS_COMPLETE | backend/assets-complete |
| GET | /api/assets/{asset_id}/download | REACT_APP_ASSETS_DOWNLOAD | backend/assets-download |
| DELETE | /api/assets/{asset_id} | REACT_APP_ASSETS_DELETE | backend/assets-delete |
| GET | /api/presets | REACT_APP_PRESETS_FETCH | backend/presets-fetch |
| POST | /api/presets | REACT_APP_PRESETS_POST | backend/presets-post |
| DELETE | /api/presets/{preset_id} | REACT_APP_PRESETS_DELETE | backend/presets-delete |
| GET | /api/settings | REACT_APP_SETTINGS_GET | backend/settings-get |
| PUT | /api/settings | REACT_APP_SETTINGS_PUT | backend/settings-put |
| GET | /api/invoices/{invoice_id}/exports | REACT_APP_EXPORTS_FETCH | backend/exports-fetch |
| POST | /api/invoices/{invoice_id}/exports | REACT_APP_EXPORTS_PRESIGNED_URL | backend/exports-presigned-url |
| POST | /api/invoices/{invoice_id}/exports/{export_id}/complete | REACT_APP_EXPORTS_COMPLETE | backend/exports-complete |
| GET | /api/invoices/{invoice_id}/exports/{export_id}/download | REACT_APP_EXPORTS_DOWNLOAD | backend/exports-download |
| PATCH | /api/invoices/{invoice_id}/exports/{export_id} | REACT_APP_EXPORTS_RENAME | backend/exports-rename |
| DELETE | /api/invoices/{invoice_id}/exports/{export_id} | REACT_APP_EXPORTS_DELETE | backend/exports-delete |
| GET | /api/invoices/{invoice_id}/originals | REACT_APP_ORIGINALS_FETCH | backend/originals-fetch |
| POST | /api/invoices/{invoice_id}/originals | REACT_APP_ORIGINALS_PRESIGNED_URL | backend/originals-presigned-url |
| POST | /api/invoices/{invoice_id}/originals/{original_id}/complete | REACT_APP_ORIGINALS_COMPLETE | backend/originals-complete |
| GET | /api/invoices/{invoice_id}/originals/{original_id}/download | REACT_APP_ORIGINALS_DOWNLOAD | backend/originals-download |
| DELETE | /api/invoices/{invoice_id}/originals/{original_id} | REACT_APP_ORIGINALS_DELETE | backend/originals-delete |
| POST | /api/import/text | REACT_APP_IMPORT_TEXT | backend/import-text |
| POST | /api/import/file | REACT_APP_IMPORT_FILE | backend/import-file |
| POST | /api/invoices/{invoice_id}/import/{original_id} | REACT_APP_IMPORT_ATTACH | backend/import-attach |
| GET | /api/backup/manifest | REACT_APP_BACKUP_MANIFEST | backend/backup-manifest |
| GET | /api/backup/{collection} | REACT_APP_BACKUP_COLLECTION | backend/backup-collection |
| POST | /api/backup/stage | REACT_APP_BACKUP_STAGE | backend/backup-stage |
| POST | /api/backup/restore | REACT_APP_BACKUP_RESTORE | backend/backup-restore |
| POST | /api/maintenance/abandoned-uploads | REACT_APP_MAINTENANCE_ABANDONED | backend/maintenance-abandoned |
| POST | /api/maintenance/invoices/{invoice_id} | REACT_APP_MAINTENANCE_INVOICE | backend/maintenance-invoice |
| GET | /api/msmepetitions/cases | REACT_APP_CASES_FETCH | backend/cases-fetch |
| POST | /api/msmepetitions/cases | REACT_APP_CASES_POST | backend/cases-post |
| GET | /api/msmepetitions/cases/{case_id} | REACT_APP_CASES_GET | backend/cases-get |
| PUT | /api/msmepetitions/cases/{case_id} | REACT_APP_CASES_UPDATE | backend/cases-update |
| DELETE | /api/msmepetitions/cases/{case_id} | REACT_APP_CASES_DELETE | backend/cases-delete |
| GET | /api/msmepetitions/backup | REACT_APP_CASES_BACKUP | backend/cases-backup |
| POST | /api/msmepetitions/backup/restore | REACT_APP_CASES_RESTORE | backend/cases-restore |
| GET | /api/msmepetitions/recoveries | REACT_APP_RECOVERIES_FETCH | backend/recoveries-fetch |
| POST | /api/msmepetitions/recoveries | REACT_APP_RECOVERIES_POST | backend/recoveries-post |
| GET | /api/msmepetitions/recoveries/{recovery_id} | REACT_APP_RECOVERIES_GET | backend/recoveries-get |
| PUT | /api/msmepetitions/recoveries/{recovery_id} | REACT_APP_RECOVERIES_UPDATE | backend/recoveries-update |
| DELETE | /api/msmepetitions/recoveries/{recovery_id} | REACT_APP_RECOVERIES_DELETE | backend/recoveries-delete |
| GET | /api/msmepetitions/recoveries/backup | REACT_APP_RECOVERIES_BACKUP | backend/recoveries-backup |
| POST | /api/msmepetitions/recoveries/backup/restore | REACT_APP_RECOVERIES_RESTORE | backend/recoveries-restore |
| POST | /api/profile/image/presigned-url | REACT_APP_PROFILE_IMAGE_PRESIGNED_URL | backend/profile-image-presigned-url |
| GET | /api/profile/image | REACT_APP_PROFILE_IMAGE_FETCH | backend/profile-image-fetch |
| PUT | /api/profile/image | REACT_APP_PROFILE_IMAGE_SAVE | backend/profile-image-save |
| GET | /api/trash | REACT_APP_TRASH_FETCH | backend/trash-fetch |
| POST | /api/trash/{invoice_id}/restore | REACT_APP_TRASH_RESTORE | backend/trash-restore |
| DELETE | /api/trash/{invoice_id} | REACT_APP_TRASH_DELETE | backend/trash-delete |

Release readiness: the final local plan hashes 224 deployed files. The latest AWS CLI credential refresh failed; reauthentication and fresh identity/Free-plan/credit checks are mandatory before approved deployment. The plan retains the last successful verification timestamp and clearly marks it as historical. No full-cutover cloud mutation has occurred.

Current cloud checkpoint (13 December 2026): MSME is UPDATE_COMPLETE on 14 Node.js 24 operations, with 10 live isolated synthetic checks and 24 public preflights passed; synthetic rows were removed. Invoice cutover failed on an empty SAM-generated API method map and remains UPDATE_ROLLBACK_IN_PROGRESS on InvoiceLedgerTable. Corrected explicit methods and per-method Cognito/public-OPTIONS definitions are ready locally; their processed MSME counterpart passed review and deployed. Invoice retry must wait until AWS finishes rollback. The published invoice session preflight still passes. All three retained-table backups are AVAILABLE. Trash/profile/column-label flags stay false; frontend build/publication remains pending. Existing cutover approval remains recorded; no repeat approval is needed for the same corrected scope.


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

Register selection and client numbering (13 December 2026): Petitions and Recovery now share optional PDF row selection, Select displayed, Clear selection and visible selected counts. Only selected visible rows reach the PDF dialog; no selection falls back to the complete filtered register. Recovery checkboxes appear at the left of desktop rows and mobile cards. Stable class-based table widths avoid shifting the party/payment columns when selection is enabled.

Prepare register PDF now offers checked column choices, Select all / reset and a one-column minimum with a plain-English message. The renderer accepts only columns from its permitted catalog, rescales the remaining weights to the full landscape page and repeats a serial cell on continuation chunks only when the S. No. column is present. Text in the first selected column is never replaced by the old column-zero continuation shortcut. Recovery client-copy catalogs, rows and KPI cards exclude advocate fees; only the existing explicit office-copy confirmation can enable fee columns. Period filtering happens before numbering, and lifetime recovery balances retain their previous meaning.

S. No. is now a derived, per-client display/export number for screen registers, CSV, register PDFs and client statement DTO/PDF rows. Counters start at 1 within each normalized client in the current filtered/selected/period result. Existing persisted serialNo values remain editable ordering keys, labeled Order within client in forms; new records suggest the next order within the chosen client and show their automatic display number separately. Existing DynamoDB records, schemas, IDs, versions, ownership and exact money calculations are unchanged. Backend CSV helpers are not an active route; current register CSV downloads are generated by the frontend models. No data migration or AWS deployment is involved.

Verification for this change: npm run typecheck passed; 62 focused Jest tests across nine files passed, including the explicit Vidya Prakashan [1,3,4,6,7] and University [2,5] examples, statement PDF cells, selected rows/columns, continuation without S. No., fee privacy and new-record order suggestions. Isolated npm start compiled successfully (existing CRA dev-server deprecation notices remain). Contract-validated synthetic browser fixtures passed both registers at 320, 375, 768, 1280 and 1440 pixels, with no horizontal overflow, full-height shell/sidebar, 44px column-choice targets and action pills above a simulated 92px Netlify badge. Selected-column PDF downloads at 375/1440 were readable landscape A4 and retained text without client-copy fee headings. Light, Dark and System chooser checks passed. The local extraction worker timeout was increased to 25 seconds for cold starts; initial harness locator/fixture/theme assertions were corrected before final passes. No production frontend build, AWS mutation or real-client data access occurred. The single ignored frontend/.env remains the only environment file. Production frontend build/publication remains with the owner.

Register PDF letterhead default (13 December 2026): Logo now starts checked alongside Name and Advocate in both register PDF dialogs. The existing saved-profile logo lookup and missing-logo guidance are preserved; users can untick Logo.
Letterhead choices now share a compact single row with 44px label targets, including mobile widths.

Register letterhead and subtitle (13 December 2026): added Mobile number, checked by default, using the saved issuer.mobile value; an empty saved number is omitted. PDF letterhead pagination reserves the wrapped mobile line height. Removed Filtered register, All dates and Selected by filing/payment date boilerplate from the generated subtitle; selected date ranges and recovery copy/lifetime-balance context remain. Four letterhead choices stay in one row; narrow screens place each checkbox above its label to retain readable text and 44px targets.

Register PDF download emphasis (13 December 2026): Download PDF now uses the existing theme-aware primary button style and a decorative download icon. Download behavior and secondary actions are unchanged.

Single-scroll register redesign (13 December 2026): replaced the on-screen 14-column petition and 12-column recovery grids with a shared, viewport-fitting summary table on desktop. Each row shows the parties, key dates/latest payment, exact INR amounts and visible actions; View details opens the complete read-only hearing/payment history, notes and office-only fee information. Phones and narrow tablets use the existing cards, with long arbitration notes behind a labeled disclosure. The page is the sole vertical register scroll owner; summary headings stick to its edge, with the offset tied to the page inset. Selection remains on the left and both screen presentations share the same selected IDs and derived per-client numbers. Existing content-tail padding keeps final-row actions above the fixed pills and hosting badge.

Complete original tables remain print-only, with repeated headings, no UI buttons and rows allowed to continue across pages. Recovery client-copy print columns still obey the existing confirmed fee gate. RegisterPrintDialog, PDF column/period/letterhead choices, KPI totals, filters, sorting, monthly statements, CSV, backups and versioned editing are unchanged. New detail dialogs are excluded from browser printing. No backend/schema, money-calculation, cloud or infrastructure changes were made.

Other-page scroll audit: Bills browse as cards/lists, Import tables grow within their dialog body, and History comparison values now grow within that same body instead of a capped inner preformatted scroller. Client Reports retains its explicitly requested independent setup/options/preview panes; it has no nested register table. The retired hostingBadge observer remains absent; the full-height shell, footer and fixed 96px-plus-safe-area action offset are unchanged.

Single-scroll verification (13 December 2026): npm run typecheck passed; 31 focused Jest tests across the register and PDF-option suites passed, with the updated petition detail/disclosure test rechecked after the card adjustment. Development compilation succeeded; the temporary port 3001 preview was stopped and remaining checks used a separate headless session against the current port 3000 bundle with all API requests mocked. Both registers passed scroll/layout checks at 320, 375, 430, 768, 1024, 1280 and 1440 pixels plus 844x390 landscape. Checks covered one active vertical page scroller, no viewport horizontal overflow, full-height shell/sidebar, left-side selection, sticky page headings, full detail dialogs, and clickable final-row controls above simulated Netlify badge/floating pills. Desktop 42px recovery controls were corrected to 44px; short landscape card actions use a compact row. Browser-generated print PDFs retained the final record in both registers, with recovery client-copy fee columns hidden. Light and Dark layouts were checked; History comparison values were verified to use one modal-body scroller at 320/1280. Only frontend/.env exists. No production build, AWS mutation, backend/schema change or real-record access occurred; owner publication remains separate.

Hearing removal emphasis (13 December 2026): Remove hearing uses a theme-aware red-tinted background, red border/text and a decorative trash icon. The existing draft-removal behavior is unchanged; touch targets remain at least 44px.

Petition detail refinement (13 December 2026): reorganized the read-only modal into a party header with stage/priority badges, case metadata, four exact-INR amount cards with Total emphasis, an ordered hearing timeline, and quieter arbitration/notes panels. Every saved value and manual-total indication remains available. Mobile uses stacked parties and two-column metadata/amounts; the existing modal body remains the only detail scroller. No schema, calculations, editing, print/export or AWS behavior changed.

Petition detail verification (13 December 2026): TypeScript passed and the focused complete-detail/close regression test passed. Synthetic browser checks passed at 320, 375, 768, 1280 and 1440 pixels plus 844x390, covering empty/populated states, long party names/notes, exact principal and manual-total display, 44px close target, zero horizontal overflow and no nested detail-content scrollers. Light/Dark screenshots were visually reviewed. No production build, AWS mutation or stored-data change occurred.

Add hearing (13 December 2026) uses a green background, border, and text drawn from the active theme.

Petition custom fields (13 December 2026) support up to 12 optional text fields per petition. The form saves field names and values through the existing petition API. View details and register search support them, and JSON backups preserve them. The release requires updating the MSME petition backend before publishing the frontend. Custom fields are workspace details and are excluded from PDF and CSV exports.

Use the petition form to edit field values and Manage custom fields to update workspace-wide field definitions.

Petition PDF selection now sits directly above the register table or mobile cards.

Petition rows and mobile cards display labeled Edit, View details, Hearings, Change stage, and Delete petition buttons. Stage changes show the old and new stages before confirmation, and deletion requires confirmation.

Petition details now use a case brief layout with a party header, a consolidated claim summary alongside case information, a hearing timeline, and compact notes. The overview stacks on narrow screens.

Universal petition fields are saved in versioned workspace settings. Petition records store shared values separately from one-off custom fields, including a saved label so previously shared values remain visible after removal. Workspace backups retain definitions and petition backups retain values. Deploy the updated invoice settings and MSME petition handlers before publishing the frontend.

MSME Recovery exposes Payments and Change status directly on rows and mobile cards. Status changes require review. Recovery field definitions live in versioned workspace settings, and each recovery record stores its own values. JSON backups retain custom fields. Client exports exclude custom fields and office-only fees. Update the invoice settings and MSME Recovery handlers before publishing the frontend.

Bill cards show Open, Print PDF, Change status, New bill for client and Move to Trash. Open uses the theme’s primary colors on hover. Print PDF opens the PDF export dialog. Other options contains History, Duplicate and Archive or Unarchive. The card uses the same Trash confirmation and keyboard shortcuts in card and list views. Totals use Indian digit grouping and preserve the saved currency and amount.

Bills & Invoices offers an exact recipient company filter. Overview counts follow company, bill date, and search filters. Paid and unpaid amounts use recorded statuses, group totals by currency, exclude archived bills, and flag bills without a total.

Netlify production builds enable profile photos through netlify.toml. The published site on 14 December 2026 used the same API base and profile endpoints as localhost, and all three profile CORS preflights returned 204 for the Netlify origin. Publish a new frontend build to enable the feature on the deployed site. For uploads built locally, keep REACT_APP_PROFILE_ENABLED=true in the existing ignored frontend/.env.

Workspace startup and initial bill, editor, petition, recovery and report loads use layout-matched skeletons. The views wait for their required requests to settle. Dialogs loading account, document history, directory, letterhead and Trash data use local skeletons. Background refresh keeps usable data visible, and load errors replace the skeleton with feedback.

Help & walkthrough is available from workspace navigation on desktop and mobile. Guides spotlight existing controls and answer common questions from a local catalogue. Tour welcome and completion preferences are stored for the signed-in user in the current browser.

### Document-first bill editor (24 December 2026)

Edit the bill title in the header and edit addresses, dates, entries and totals directly on the document. A blank bill opens with one editable entry. Open an entry’s options for secondary amounts, reordering and page breaks. Design, Fields & columns, Branding and Checks open from the toolbar. Select an image on the document to change its asset, placement, size or visibility.

PDF preview shows the exact paginated output for the active template. Export uses that same renderer for downloads, the archive and sharing. The document canvas reflows on small screens and adds editing controls around the printed content.

### Bill editor refinements (24 December 2026)

The recipient block shows one client or company name and offers an optional distinct contact person. Choose saved client opens a searchable list with full names. The paper no longer contains hidden-field sections, the currency control, tax ID fields or the old client reference-code field. Saved values remain available to the existing PDF renderer.

Each bill row has visible movement and removal controls. More opens secondary amounts and the page-break setting. The toolbar uses Edit Bill, Preview PDF, Style & Template, Show / Hide Fields, Logo & Stamp and Check Bill. Use Show / Hide Fields to restore notes, terms, amount in words or the due date.

### Bill canvas and PDF alignment (24 December 2026)

Tracking inputs live in the editor header above the paper. The other templates follow the printed letterhead and billing details. The table uses PDF column widths and an in-table total. Row controls sit outside the document grid, with a visible strip on narrow screens. The toolbar shows the page count from the generated PDF. Preview keeps the PDF above the Save and Export dock, or beside it on short landscape screens.

The canvas and PDF share cover-date formatting, totals and automatic stamp text. The PDF labels populated Terms and Bank Details, and the editor identifies each footer field while typing.

### Bill editing controls (24 December 2026)

Displayed defaults and formatted values stay in place when an editor gets focus. The bill table has Add row, Add column and Manage columns. Row actions stay visible outside the printed columns. In short landscape layouts, the editor leaves room beside the Save and Export dock. Manage columns keeps at least one column visible and confirms deletion of a custom column containing entries.

Page options replaces Show / Hide Fields and contains document visibility settings. Optional sections opens Notes, Terms and Bank details on demand. Notes and terms can be hidden and restored with their saved text. Removing populated bank details clears the field after confirmation.

### Mobile bill editing and closing line (24 December 2026)

On narrow portrait screens, the bill editor and PDF preview sit above a dedicated Save and Export row. Short portrait screens group the secondary header controls under Bill actions. In short landscape layouts, the editor and preview sit beside the dock. The closing line stays editable in place and carries an accessible Sign-off label.

### Pinned bill details and layout controls (24 December 2026)

Open Bill details in the toolbar on small or short screens. More options contains Style & Template, Page options, Logo & Stamp, and Check Bill. Edit Layout shows each block’s position controls. Move with the handle or use Left, Center, Right, Up or Down. Done returns to the normal editor. Use Undo or Redo for a recent change. Reset layout restores the active template’s block arrangement and the bill’s image placements.

Preview and Export use the same block order and alignment as the canvas. Existing logo, signature and stamp placement fields remain on the cloud contract. While `REACT_APP_LAYOUT_CONTROLS_ENABLED=false`, extended arrangements are saved in this browser for the signed-in owner and bill. They join the normal save and autosave flow after the flag is enabled. Deployment of the extended backend contract is pending explicit AWS approval. Keep the flag false until the deployed contract is verified and the frontend that reads the extended fields is published.

### Compact bill toolbar and client controls (24 December 2026)

The bill editor groups the title, status, PDF page count, editing modes, Undo and Redo in one bar. More options contains both customization tools and document actions. Bill # sits beside the desktop title. Dates and Reference share the formatting row, and Bill details opens those fields on phones and short landscape screens.

Choose saved client is available on an empty recipient block. Once a recipient is populated, Edit client opens the saved-client picker, contact fields, and contact-person actions. Save client appears for new or changed details. Applying or saving a client shows a floating notification.

### Full-height bill editor and PDF dock (24 December 2026)

Preview PDF sits beside Save and Export in the floating dock. It becomes Edit Bill while the PDF is open. The editor and preview fill the available height, with room to scroll the last content clear of the dock. Short landscape layouts reserve space beside the dock. Enable or configure stamps from More options → Logo & Stamp.

### Compact bill workspace and template checks (24 December 2026)

The bill editor uses a compact toolbar with grouped editing controls and a slimmer workspace header to give the paper and PDF panels more height. The walkthrough remains available from workspace Help. The template smoke check edits the closing line, saves it, and verifies the PDF preview and download at 320 pixels and in landscape.

### Advocate expense bill text alignment (24 December 2026)

On existing and new Advocate Expense Bills, the cover note, closing line, and signer text align with the table and the To label. The cover note and closing line each have a one-line gap above them. This applies in the editor, PDF preview, and export. The text and the recipient-address inset are retained.

### Bill total controls (24 December 2026)

Bill total sits in the right-hand action rail on wide workspaces. On narrower screens it sits below Add row, Add column and Manage columns, above Optional sections. An active total override is marked and can be cleared in one click. When Amount in words is enabled, leaving it blank uses automatic wording. Fill amount in words copies the current wording into the editable field. Check Bill shows the override alongside the calculated total when an override is active.

### Two-row bill editor header (24 December 2026)

Bill # sits next to the document title. Issue date, Due date when enabled, Reference, and Other details share the formatting row beside Edit Layout. The controls wrap as space narrows. On phones and short screens, Bill details opens the tracking fields. Fit width is the default and editor zoom changes only the on-screen paper. Entry actions sit beside each row in wide workspaces and below each row on narrower screens. The editor and PDF scrollbars extend to the bottom of the workspace, with scroll clearance above the floating dock.

EB Garamond and Libre Baskerville are bundled locally as Latin WOFF faces under OFL 1.1. Both work in the editor, PDF preview and export. The rupee sign uses a bundled Noto Sans glyph when the selected PDF font does not contain it. Keep `REACT_APP_EXTENDED_FONTS_ENABLED=false` in the ignored `frontend/.env` until an approved backend release accepts the new names. Until then, local choices are scoped to the signed-in account and browser, and API records use Noto Serif. After the flag is enabled, opening and saving a bill on the same device syncs its local typeface if the cloud record still uses the fallback. Local preset and revision overrides remain available on that device.

### Client bill number label (24 December 2026)

In the bill editor header and compact Bill details panel, the document number label reads `Bill number of this client - {client name}` when a recipient organization or client name is present, and `Bill number` otherwise. The label wraps cleanly on narrow viewports without clipping or horizontal overflow.


### Envelope Labels

Open **Envelope Labels** from the workspace navigation on desktop or mobile. Choose Take photo on a phone to open the device camera, Add files for existing photos or PDFs, or Add manually to type a recipient without a file. Camera photos stay in the browser. For a camera photo or a single photo upload, drag the sliders on the photo or open Adjust crop edges for precise controls. Save edit reads the selected area. A full-frame selection keeps the whole photo. PDFs and batches still use Add files. If a browser cannot decode a HEIC photo, take a JPEG instead or type the address. Review the editable address against the source and choose Approve or Remove. Choose Preview PDF to review the labels. The **Print on** menu defaults to **4 × 9 in envelope** unless the draft already has a print format selected. Each PDF page is 9 inches wide and 4 inches high and prints one recipient copy. Choose **A4 label sheet** to print multiple labels on one sheet and adjust Columns per sheet and Rows per sheet. Print text size ranges from 10 to 16 points and defaults to 12. App text size in the account appearance controls applies to the interface. Choose Download PDF once the preview updates. The sender starts with the office address and phone from My Default Profile. The sender dropdown offers the default, saved senders and a custom address for the current draft. The custom sender form offers Save as default sender. This saves an envelope-only default to the signed-in account’s private presets for desktop and mobile. A saved browser-only envelope default syncs when the account has no envelope sender yet. Drafts using the default follow the account sender. A custom sender stays with its draft. The preview and download use the same verified PDF. Later uploads append to the same draft. Remove an uploaded file to remove its recipients, or use Clear files to empty the draft and keep the sender details. Use Add files for an address directory PDF as well as a ledger. A table with recognisable name and address headings can place those columns in a different order on each page. Phone, row number, city, district, state and PIN columns are optional. Clear photos of a single address can be read with or without a To heading. Correct or omit unreadable phone numbers before approval. If a page cannot be split into recipients, enter the first address and use Add another recipient from this page for any remaining labels. OCR uses the locally served English model. The public envelope-ocr/THIRD_PARTY_NOTICES.txt contains the OCR and PDF licenses. The directory reader keeps wrapped cells together and asks for manual review when it cannot separate rows safely. Directory totals and page footers are excluded. Reopening an older draft automatically rereads untouched blank PDF pages and retains existing edits and approval decisions. Identical files and repeated complete addresses are identified across uploads. Review conflicts individually before printing. Print at **Actual Size / 100%** using the paper size selected in the preview.

Install the frontend dependencies with `npm ci` from `frontend`. The existing postinstall script copies Tesseract's browser worker, its Apache-licensed WebAssembly core, and the English model into the ignored `public/envelope-ocr` folder. For an existing install, run `node scripts/prepare-frontend.cjs`. Serve these files from the same origin as the app. There is no backend migration. Tesseract.js, Canvas, PDF.js and pdf-lib do all document processing in the browser. Drafts and original files are stored in IndexedDB under the signed-in workspace account and stay on the current device and browser profile. Open Manage drafts from the page header to download a local archive of the envelope drafts, source files and sender settings before changing accounts or app origins. Choose Restore envelope backup under the target sign-in and confirm the draft count. Reimporting the same archive keeps the existing drafts. Deleting a batch removes its stored originals. A separate downloaded PDF is managed by the user. Recipient review marks required fields and OCR discrepancies beside the editable address. A source with no clear address opens a blank form for manual review or removal.

Use a clear, uncropped photo of the printed address. Compare the name, line order, PIN, and each phone digit with the source, including cases where both readings agree. This release uses the English Tesseract model and standard Helvetica PDF fonts. Other scripts may require a supported transcription and unavailable glyphs block PDF generation. Photos with missing or mixed blocks require manual selection or entry. Confirm physical print scale with the first sheet.
`npm run typecheck` and 13 focused Jest tests passed. The local Playwright smoke test used real OCR at all four right-angle orientations and positioned digital PDF text. It checked 320px review, failure recovery by exclusion, duplicate uploads, draft reload, verified PDF preview and download. A separate seven-label sample was checked by PDF text region and visually inspected on both sheets.
