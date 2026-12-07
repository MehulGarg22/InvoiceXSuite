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
