# NyayDesk

NyayDesk brings bills, MSME petitions, recovery payments and client reports into one advocate workspace.

The current checkout is `D:\project\NyayDesk\backend`. Cloud cutover completed on 13 December 2026. Both existing stacks are UPDATE_COMPLETE: 48 invoice and 14 MSME Node.js 24 operations, no shared layers. All three table backups remain available. TTL on expiresAt is ENABLED. Invoice live checks passed 16 trusted-IAM synthetic handler calls (bill versions, 30-day Trash restore/permanent deletion, heading persistence, signed avatar upload/download/removal), 111 preflights across the approved origins, and readable unauthorized gateway responses. MSME previously passed 10 synthetic calls and 24 preflights. Synthetic rows and files were cleaned; no real client records were edited. Trash/profile/column-label flags are enabled in the single ignored local frontend/.env, and the localhost development server was restarted. Valid signed-in browser verification remains distinct from the trusted-IAM handler checks. The owner still performs production frontend build/publication and supplies the same flags in hosting.

Run the frontend from `frontend/`:

```powershell
npm.cmd ci
npm.cmd start
```

Keep exactly one ignored application environment file, `frontend/.env`. It holds the existing Cognito public app identifiers, both API base URLs and the operation paths from [routes.json](backend/routes.json). The client calls AWS directly using Cognito ID tokens. Keep `REACT_APP_TRASH_ENABLED=false` `REACT_APP_PROFILE_ENABLED=false` and `REACT_APP_COLUMN_LABELS_ENABLED=false` until their cloud routes are deployed and verified.

Run backend verification from `backend/`:

```powershell
npm.cmd ci
node package-handlers.mjs
node generate-templates.mjs
npm.cmd test
sam validate --lint --region us-east-1 -t template.yaml
sam validate --lint --region us-east-1 -t msmepetitions-template.yaml
```

Run focused frontend checks from `frontend/`:

```powershell
npm.cmd run typecheck
npm.cmd test -- --watchAll=false --watch=false --runInBand --runTestsByPath src/components/invoices/Workspace.navigation.test.tsx src/components/registers/period.test.ts
```

The owner runs the production frontend build. Do not run legacy Python suites or the old local-memory server workflow for this migration. Retired Python/runtime archives were deleted with owner approval; current Node source, tests and fresh-account deployment tools remain.

The responsive shell uses available pane width for the editor split, touch-sized controls, scrollable dialogs, rendered PDF previews and Light/Dark/System themes. The full architecture, eleven product features and eight PDF/UI additions are listed in [the upgrade report](docs/nyaydesk-upgrade.md). Browser checks use only synthetic data and block external services.

Every operation has a readable `entry.mjs` and a reproducible self-contained `index.mjs`. Edit source in `backend/src/`, then repackage. The two templates under `infrastructure/` preserve the existing stacks and stateful logical IDs. The generator also writes path-adjusted copies under `backend/`. No Lambda layers are deployed.

AWS changes require a reviewed plan, explicit approval, a non-root identity, active Free account credits and `us-east-1`. See [the deployment procedure](backend/MIGRATION_SOP.md), [architecture](docs/invoice-ledger-architecture.md), [deployment details](docs/invoice-ledger-deployment.md) and [verification history](docs/invoice-ledger-handoff.md).
