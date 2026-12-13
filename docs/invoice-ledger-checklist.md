# NyayDesk release checklist

- Verify the approved account, non-root identity, us-east-1, active Free plan, credits and expiry before any cloud mutation.
- Run focused Node tests, frontend typecheck and relevant Jest checks. Do not run a production frontend build on the owner's behalf.
- Package current Node operations and lint both SAM templates. Inspect processed API definitions with backend/verify-api-template.mjs; lint alone does not prove routes/auth were generated.
- Back up all three existing tables and retain rollback packages privately before updates.
- Review change sets for retained storage/Cognito replacement, unexpected IAM changes, missing routes and nonpublic OPTIONS.
- Verify Node.js 24, no shared layers, exact file bytes, 409 conflicts, Trash recovery/expiry, signed images, optional headings and backup restoration using isolated synthetic data.
- Verify the actual browser URL/origin and a valid signed-in session. API-only tests do not establish browser sign-in success.
- Enable feature flags only after their corresponding deployed routes pass. Keep one ignored frontend/.env.
- The owner builds and publishes the frontend. Verify hosting flags, API/Cognito configuration, CSP and direct-route fallback.
- For a new account, follow account-migration-guide.md and preserve the source until restored data and tenant isolation are accepted.
