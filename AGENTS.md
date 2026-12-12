# InvoiceLedger

- Work from the inner checkout with `backend`, `frontend`, `infrastructure`, and `scripts`. The active client is CRA 5 with React and TypeScript. The session backend is standalone Node.js 24 ESM. The remaining handlers are Python 3.13 REST v1 pending migration. Archived conversion references and fixtures are outside active source paths.
- Keep Pydantic and Zod wire contracts aligned. The default template is `advocate-expense-bill`. Preserve version-conditional saves, immutable revisions, original file and PDF bytes, and the three branding asset references.
- Derive ownership only from the verified Cognito ID-token subject. Use the `USER#<sub>` partition and `users/<sub>/` prefixes. Use only ignored frontend/.env. npm start connects directly to the configured cloud REST APIs and S3. Endpoint variable names and paths are mapped in backend/routes.json.
- Keep sample data synthetic. Keep Cognito IDs, AWS identity details, signed URLs, tokens, backup archives, and original files outside source control.
- Use targeted Node tests, CRA typecheck and Jest, SAM lint and brief responsive checks. Do not run legacy Python suites, a production frontend build or long browser sweeps for this migration. Run documentation commands from the locations identified in the README.
- The owner runs the production frontend build. Any AWS mutation requires separate explicit approval, verified Free account and credits, and `us-east-1`. Record actual results in `docs/invoice-ledger-handoff.md`.
