# DDG frontend conversion

The frontend now starts with Create React App 5.0.1. The existing Python service supplies the workspace owner, drafts, revisions, files, settings and backups. React renders the PDF in the browser and displays it with the matching local PDF.js worker.

## Try it on Windows

Use two PowerShell windows. Start the in-memory backend from the repository root in the first window.

```powershell
Set-Location 'D:\project\Dynamic Document Generation (DDG)\ddg'
& .\scripts\ddg-local-backend.ps1
```

Start CRA in the second window. A fresh checkout needs `npm.cmd ci` before its first start. The clean install copies the matching PDF.js worker and selects the loopback-only webpack development-server configuration.

```powershell
Set-Location 'D:\project\Dynamic Document Generation (DDG)\ddg\frontend'
npm.cmd start
```

Open [Your resumes](http://localhost:3000/#/dashboard). CRA reads `HOST=localhost` and `REACT_APP_DDG_DEVELOPMENT=true` from `.env.development`. Use a new terminal if a previous shell overrides these values. The proxy connects to the Python service over IPv4 loopback on port 8000. This test workspace opens directly and starts empty each time the Python process starts. Local edits can be preserved with **Backup and restore**.

The private sign-in form uses the public Cognito pool ID, public app client ID and HTTPS API base address from the three corresponding `REACT_APP_*` variables in `.env.example`. With local development mode off, protected routes open only after the API returns a workspace owner. The temporary-password flow handles any attributes Cognito requires. The current AWS API expects the original OAuth scope. The Phase 2 template accepts direct SRP sign-in tokens. Cloud publication and signed-in AWS acceptance remain pending.

## Verification

| Check | Result |
| --- | --- |
| Clean installation with `npm.cmd ci` | Passed on Windows with Node 22.14.0 |
| `npm.cmd run typecheck` | Passed, including a follow-up check for unused locals |
| `npm.cmd test -- --watchAll=false` | 14 tests passed across 3 suites, including first-login handling, owner denial, preserved API errors and signed storage headers |
| Browser regression suite | 7 Chrome tests passed against the existing Python backend. They covered all six templates, searchable and linked PDF output, exact archived and original files, mobile layout, offline recovery, conflicts, accessibility, photos, named revisions and ZIP merge/replace. The final run used ports 3013 and 8013 because the IDE preview occupied port 3000. |
| Schema, fonts and PDF worker | The Zod schema matches the original file, all 24 PDF font styles have static imports and the copied worker matches the pinned package byte for byte |
| npm audit | Production dependencies had zero reported advisories. Development tooling had 29 moderate and 7 low findings. The final audit reported zero high or critical findings. |

The browser tests start their own CRA and Python processes. They default to ports 3000 and 8000. Set `DDG_E2E_FRONTEND_PORT` and `DDG_E2E_BACKEND_PORT` to unused ports before running `npm.cmd run test:e2e` when another local preview is open.

The owner runs the production build manually. Cloud sign-in acceptance and deployment require the Phase 2 API changes. The public website continues to serve the previous release.

## Changed files

Paths below are relative to the DDG repository. Moved modules appear at both paths so the inventory also identifies every removed path.

| Change | Path |
| --- | --- |
| Modified | `.env.example` |
| Added | `frontend/.env.development` |
| Added | `frontend/.env.example` |
| Added | `frontend/.env.production` |
| Added | `frontend/.gitignore` |
| Added | `frontend/.npmrc` |
| Added | `frontend/ddg-phase-1.md` |
| Removed | `frontend/index.html` |
| Modified | `frontend/package-lock.json` |
| Modified | `frontend/package.json` |
| Modified | `frontend/playwright.config.ts` |
| Modified | `frontend/public/ddg-third-party-notices.txt` |
| Added | `frontend/public/index.html` |
| Added | `frontend/public/manifest.json` |
| Added | `frontend/scripts/dev-server.cjs` |
| Added | `frontend/scripts/prepare-frontend.cjs` |
| Removed | `frontend/src/api.ts` |
| Added | `frontend/src/App.tsx` |
| Added | `frontend/src/components/footer/footer.tsx` |
| Added | `frontend/src/components/landingpage.tsx` |
| Added | `frontend/src/components/loginAuth/auth.ts` |
| Added | `frontend/src/components/loginAuth/authContext.test.tsx` |
| Added | `frontend/src/components/loginAuth/authContext.tsx` |
| Added | `frontend/src/components/loginAuth/RouteGuard.tsx` |
| Added | `frontend/src/components/resumes/content.tsx` |
| Added | `frontend/src/components/resumes/Dashboard.tsx` |
| Added | `frontend/src/components/resumes/design.tsx` |
| Added | `frontend/src/components/resumes/Editor.tsx` |
| Added | `frontend/src/components/resumes/fields.ts` |
| Added | `frontend/src/components/resumes/history.tsx` |
| Added | `frontend/src/components/resumes/pdf.tsx` |
| Added | `frontend/src/components/resumes/preview.tsx` |
| Added | `frontend/src/components/resumes/quality.tsx` |
| Added | `frontend/src/components/resumes/resumeActions.ts` |
| Added | `frontend/src/components/resumes/templates.ts` |
| Added | `frontend/src/components/resumes/transfer.tsx` |
| Added | `frontend/src/components/resumes/ui.tsx` |
| Added | `frontend/src/components/resumes/useDraft.ts` |
| Added | `frontend/src/components/resumes/WorkspaceLayout.tsx` |
| Added | `frontend/src/components/routes/routes.tsx` |
| Removed | `frontend/src/content.tsx` |
| Modified | `frontend/src/ddg.css` |
| Removed | `frontend/src/design.tsx` |
| Removed | `frontend/src/fields.ts` |
| Removed | `frontend/src/history.tsx` |
| Added | `frontend/src/index.tsx` |
| Removed | `frontend/src/main.tsx` |
| Removed | `frontend/src/model.test.tsx` |
| Removed | `frontend/src/model.ts` |
| Added | `frontend/src/models/model.test.tsx` |
| Added | `frontend/src/models/resume.ts` |
| Removed | `frontend/src/pdf.tsx` |
| Added | `frontend/src/preflight.css` |
| Removed | `frontend/src/preview.tsx` |
| Removed | `frontend/src/quality.tsx` |
| Added | `frontend/src/react-app-env.d.ts` |
| Added | `frontend/src/services/api.test.ts` |
| Added | `frontend/src/services/api.ts` |
| Added | `frontend/src/setupTests.ts` |
| Removed | `frontend/src/templates.ts` |
| Removed | `frontend/src/transfer.tsx` |
| Removed | `frontend/src/ui.tsx` |
| Removed | `frontend/src/useDraft.ts` |
| Modified | `frontend/tests/ddg.spec.ts` |
| Modified | `frontend/tsconfig.json` |
| Removed | `frontend/vite.config.ts` |

The install hook recreates `frontend/public/pdf.worker.min.mjs` from the locked PDF.js dependency. Git excludes this generated copy.
