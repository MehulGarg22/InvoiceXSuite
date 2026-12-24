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

Install the frontend dependencies with `npm ci` from `frontend`. The existing postinstall script copies Tesseract's browser worker, its Apache-licensed WebAssembly core, and the English model into the ignored `public/envelope-ocr` folder. For an existing install, run `node scripts/prepare-frontend.cjs`. Serve these files from the same origin as the app. There is no backend migration. Tesseract.js, Canvas, PDF.js and pdf-lib do all document processing in the browser. Drafts and original files are stored in IndexedDB under the signed-in workspace account and stay on the current device and browser profile. Open Manage drafts from the page header to download a local archive of the envelope drafts, source files and sender settings before changing accounts or app origins. Choose Restore envelope backup under the target sign-in and confirm the draft count. Reimporting the same archive keeps the existing drafts. Deleting a batch removes its stored originals. A separate downloaded PDF is managed by the user. If approval is disabled, the form lists the required fields.

Use a clear, uncropped photo of the printed address. Compare the name, line order, PIN, and each phone digit with the source, including cases where both readings agree. This release uses the English Tesseract model and standard Helvetica PDF fonts. Other scripts may require a supported transcription and unavailable glyphs block PDF generation. Photos with missing or mixed blocks require manual selection or entry. Confirm physical print scale with the first sheet.
