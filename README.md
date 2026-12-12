## Migration status on 13 December 2026

Work from D:\project\NyayDesk\backend. This checkout is in transition. Only the session Lambda has moved to standalone Node.js 24 ESM. The other ten handlers still use Python and their existing contracts. Do not describe the full migration as complete.

The sole application environment file is ignored frontend/.env. npm start runs react-scripts start and calls Cognito, the two REST API stages and signed S3 URLs directly. No local API or storage proxy is part of this workflow. The frontend install helper only copies the PDF worker.

Use REACT_APP_UserPoolId, REACT_APP_ClientId, REACT_APP_BASE_URL, REACT_APP_MSME_PETITIONS_BASE_URL and INLINE_RUNTIME_CHUNK=false. Every REST operation has its own endpoint path variable. See backend/routes.json for the full method, path, variable and planned Lambda folder mapping. Profile routes in that manifest are proposed and have no deployed implementation yet.

Local SAM definitions allow localhost:3000, Netlify and the configured CloudFront origin. Pass CloudFrontOrigin to the MSME stack. Session OPTIONS is public and returns 204. GET uses verified Cognito ID-token claims, aud and sub. Gateway error responses include CORS headers. Browser behavior against AWS remains unverified until these changes are deployed with separate approval.

Existing logical IDs and storage resources are preserved. Never replace or import over existing tables and buckets during code migration. AWS mutations require verified Free account plan, credits, non-root identity, us-east-1 and explicit approval of the concrete deployment plan.

The remaining work includes the other standalone Node handlers, profile operations, domain service extraction, the responsive UI upgrade, operational scripts and full feature preservation checks. Do not remove Python source until its replacement preserves the existing data and concurrency contracts.

---

# InvoiceLedger

InvoiceLedger is a private, multi-user workspace for invoices and expense bills. It supports versioned drafts, six PDF layouts, reusable logo/signature/stamp assets, immutable revisions, exact attached originals and archived PDFs, and private ZIP backup and restore.

## Start locally

From the inner checkout at `D:\project\InvoiceLedger\backend`, start the frontend in one PowerShell window.

```powershell
Set-Location frontend
npm.cmd ci
npm.cmd start
```

Open `http://localhost:3000` and sign in with Cognito. The start command reads the deployed pool, public app client, and API URL from the gitignored `frontend/.env.production.local`. The localhost CRA server forwards API calls and signed-file requests to the deployed AWS services in `us-east-1`. Edits affect the signed-in AWS workspace.

For isolated testing with throwaway data, start `./scripts/invoice-ledger-local-backend.ps1` from the project root and run `npm.cmd run start:local` in `frontend`. Playwright starts both local processes automatically.

## Verify locally

From the project root:

```powershell
$env:PYTHONPATH = (Resolve-Path -LiteralPath backend).Path
backend/.venv/Scripts/python.exe -m pip install -r backend/requirements-dev.txt
backend/.venv/Scripts/python.exe -m pytest -q
sam validate --lint --template-file infrastructure/template.yaml --region us-east-1
./scripts/invoice-ledger-build-lambda.ps1
backend/.venv/Scripts/python.exe scripts/invoice-ledger-verify-lambda.py
```

From `frontend`, with the local development servers stopped so Playwright can start them:

```powershell
npm.cmd run typecheck
npm.cmd test -- --watchAll=false
npm.cmd run test:e2e
```

The Lambda packaging tool writes nine function ZIPs and the shared Linux x86-64 Python 3.13 layer to `.invoice-ledger-artifacts`. The owner runs the frontend production build manually. AWS changes require separate approval.

- [User guide](docs/invoice-ledger-user-guide.md)
- [Architecture](docs/invoice-ledger-architecture.md)
- [Deployment](docs/invoice-ledger-deployment.md)
- [Release checklist](docs/invoice-ledger-checklist.md)
- [Implementation handoff](docs/invoice-ledger-handoff.md)
