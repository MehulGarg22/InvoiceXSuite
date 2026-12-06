# InvoiceLedger release checklist

## Local verification

- [ ] Backend focused and full pytest suites pass with the expected frozen-fixture warning.
- [ ] CRA typecheck, non-watch Jest, and localhost Playwright pass.
- [ ] Advocate template opens by default. Verify cross-template rendering, exact file bytes, conflict recovery, backups, and WCAG checks on the test paths.
- [ ] SAM lint passes in `us-east-1`. The verifier checks the nine functions, shared Python 3.13 x86-64 Linux layer, SHA-256 hashes, and 42 routes.
- [ ] Review the [handoff](invoice-ledger-handoff.md) for the actual run results.

## Approved release

- [x] Verify owner approval, AWS Free-plan eligibility, credits, profile, and `us-east-1`.
- [x] Verify the stack prefix and intended existing Cognito pool/client.
- [x] Configure the approved frontend environment and have the owner manually run the frontend production build.
- [x] Publish the owner-built frontend and run the deployed smoke checks.
- [ ] Sign in and run the two-user test on synthetic data.
- [ ] Retain source and the ten verified deployment ZIPs with checksums. Keep secrets and private backup/export data separate.

## Publication verification

Verified on 7 December 2026. The InvoiceLedger stack reached `CREATE_COMPLETE` in `us-east-1`. Before publication, the AWS Free plan was active and unexpired, remaining credits were positive, and the compiled Cognito and API settings matched the stack.

- The owner-built frontend was uploaded to private S3 and the CloudFront invalidation completed.
- CloudFront returned HTTP 200 with the exact compiled HTML and served the main JavaScript and PDF worker.
- Live smoke verified all 42 REST API v1 Lambda proxy routes with `COGNITO_USER_POOLS` authorization. The session endpoint returned the expected CORS preflight headers and HTTP 401 with the configured CORS and security headers for an anonymous request.
- Authenticated sign-in and the two-user test are the remaining acceptance checks.
