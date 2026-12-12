## Migration status on 13 December 2026

Work from D:\project\NyayDesk\backend. This checkout is in transition. Only the session Lambda has moved to standalone Node.js 24 ESM. The other ten handlers still use Python and their existing contracts. Do not describe the full migration as complete.

The sole application environment file is ignored frontend/.env. npm start runs react-scripts start and calls Cognito, the two REST API stages and signed S3 URLs directly. No local API or storage proxy is part of this workflow. The frontend install helper only copies the PDF worker.

Use REACT_APP_UserPoolId, REACT_APP_ClientId, REACT_APP_BASE_URL, REACT_APP_MSME_PETITIONS_BASE_URL and INLINE_RUNTIME_CHUNK=false. Every REST operation has its own endpoint path variable. See backend/routes.json for the full method, path, variable and planned Lambda folder mapping. Profile routes in that manifest are proposed and have no deployed implementation yet.

Local SAM definitions allow localhost:3000, Netlify and the configured CloudFront origin. Pass CloudFrontOrigin to the MSME stack. Session OPTIONS is public and returns 204. GET uses verified Cognito ID-token claims, aud and sub. Gateway error responses include CORS headers. Browser behavior against AWS remains unverified until these changes are deployed with separate approval.

Existing logical IDs and storage resources are preserved. Never replace or import over existing tables and buckets during code migration. AWS mutations require verified Free account plan, credits, non-root identity, us-east-1 and explicit approval of the concrete deployment plan.

The remaining work includes the other standalone Node handlers, profile operations, domain service extraction, the responsive UI upgrade, operational scripts and full feature preservation checks. Do not remove Python source until its replacement preserves the existing data and concurrency contracts.

---

# InvoiceLedger architecture

The React and TypeScript CRA client uses HashRouter, Axios, Zod, React Hook Form, dnd-kit, PDF.js, React PDF, and fflate. `frontend/src/components/invoices` contains the dashboard, split-pane editor, and document dialogs. `frontend/src/models/invoice.ts` is the wire-level counterpart to `backend/invoice_ledger_common/models.py`.

## Tenant and storage boundaries

- The regional API Gateway REST API uses Lambda proxy v1 at stage `prod` in `us-east-1`. Its Cognito user pool and app client are provided by CloudX Suite, and Cognito ID-token claims are validated at the Lambda boundary.
- The verified subject selects the DynamoDB `USER#<sub>` partition and S3 `users/<sub>/` prefix. DynamoDB uses conditional versions and conditional transaction writes. The archive flag is a document field. A deletion tombstone retires an ID.
- Private files use short-lived signed storage URLs. The browser PUTs with the returned SHA-256 and `If-None-Match` headers, then calls complete. Exact originals and PDFs use independent records. A PDF archive references an immutable revision.
- The backup dialog assembles a client-side private ZIP. Restore previews a strict ZIP inventory and verifies checksums, stages bytes, and then commits metadata and reference checks in a single DynamoDB transaction. Staging can survive a failed commit for retry or later cleanup.

## Rendering and local mode

The advocate expense bill is the default of six templates. React PDF builds searchable A4 or Letter output with linked contact fields, optional branded images and continued line-item tables. PDF.js renders it in the browser and audits blank pages. Monetary input is stored as decimal strings and calculated in integer minor units.

For hosted local development, CRA on `localhost:3000` forwards authenticated API requests and signed-file requests to the deployed API Gateway and private S3 storage in `us-east-1`. The browser signs in to Cognito and requests the API through its localhost origin.

For isolated development and Playwright, CRA forwards API requests to the Python loopback server on `localhost:8000`. The loopback server runs the nine Lambda route groups with memory stores. Browser drafts are stored by verified owner and document ID. Sign-out removes that owner's cached edits.
