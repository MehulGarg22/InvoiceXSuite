# InvoiceLedger

- Work from the inner checkout with `backend`, `frontend`, `infrastructure`, and `scripts`. The active client is CRA 5 with React and TypeScript. The backend is Python 3.13 REST v1. Archived conversion references and fixtures are outside active source paths.
- Keep Pydantic and Zod wire contracts aligned. The default template is `advocate-expense-bill`. Preserve version-conditional saves, immutable revisions, original file and PDF bytes, and the three branding asset references.
- Derive ownership only from the verified Cognito ID-token subject. Use the `USER#<sub>` partition and `users/<sub>/` prefixes. Preserve the local-only development boundary at ports 3000 and 8000.
- Keep sample data synthetic. Keep Cognito IDs, AWS identity details, signed URLs, tokens, backup archives, and original files outside source control.
- Run backend pytest, CRA typecheck and Jest, loopback Playwright, SAM lint, and the Linux artifact verifier for a release. Run documentation commands from the locations identified in the README.
- The owner runs the production frontend build. Any AWS mutation requires separate explicit approval, verified Free account and credits, and `us-east-1`. Record actual results in `docs/invoice-ledger-handoff.md`.
