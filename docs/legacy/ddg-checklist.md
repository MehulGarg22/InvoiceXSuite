# DDG implementation and verification

## Nine-function AWS deployment

On 6 December 2026, the active Free account held USD 199.74 in remaining credits and expired on 28 February 2027. The authorized backend change set completed with UPDATE_COMPLETE in ap-south-1. The existing workspace and external Cognito parameters were retained. All nine deployed Python 3.13 runtimes passed owner-scoped read or synthetic import checks, including the real Linux DOCX subprocess. Forty explicit HTTP API routes enforced JWT authorization and allowed the configured browser origin. All five owner records matched the pre-deployment snapshot, and both archived/original S3 PDFs matched their recorded SHA-256 checksums. The public Cognito client supports SRP and refresh tokens. Frontend production settings were generated into the ignored local environment file. The owner runs the frontend production build and upload separately.

| Phase | Verification |
| --- | --- |
| Preflight | All 10 PDF pages and sections 01–21 reviewed. The workspace copy matched the attachment by SHA-256. |
| Renderer | Chrome verified six templates, both paper sizes, searchable text and links, manual section breaks, and multipage two-column output. A sample Compact Professional resume rendered cleanly on one A4 page. |
| Cloud foundation | CloudFormation created `ddg-stack` in Mumbai through the verified Free account. Cognito rejected the initial tag format. The failed attempt left no live application resources, and provisioning succeeded with the corrected tag value. |
| AWS boundaries | Verified Cognito Lite and classic hosted login with admin-only users, the public authorization-code client, exact CloudFront callback/logout URLs, on-demand DynamoDB with deletion protection, a deployed CloudFront distribution, and private SSE-S3 buckets. CORS preflight, API rejection without authentication, and Amazon Linux Lambda startup passed. |
| AWS owner | Cognito accepted the single-owner invitation. The stack update bound Lambda to that Cognito subject and restricted its DynamoDB partition and S3 prefix to that owner. The public-boundary checks passed again after the update, and the AWS account remained on its active Free plan. |
| AWS originals and versions | CloudFormation updated the Lambda, API, and role in the existing Free account stack without replacing any resource. AWS read-back verified the migrated draft, revision, archived PDF metadata, and original metadata in DynamoDB. Both S3 PDFs matched their local SHA-256 checksums. The deployed original-file endpoint rejected unauthenticated access. |
| AWS API routes | All 40 production FastAPI method/path pairs match the SAM transform and the live API Gateway routes. CloudFormation updated the API and its Lambda invocation permissions in place. Live JWT enforcement, browser preflight, unregistered-route rejection and Lambda startup passed. Seven backend and six Chrome regression tests passed. |
| AWS website | The production frontend was uploaded to private S3 and published over CloudFront HTTPS. Chrome loaded the static app, runtime configuration, PDF worker, and attribution, then reached the hosted Cognito password form. Direct anonymous access to the S3 origin returned HTTP 403. |
| Existing Cognito sign-in | DDG’s live OAuth redirect opens the supplied `us-east-1` app client's email-first login. API Gateway uses that pool and client, and Lambda maps its verified owner to the existing S3 and DynamoDB workspace. The original app client settings were preserved. Backend regression tests verified that the new identity can read an existing resume and the previous identity is rejected. |
| Resume editor | TypeScript and five Vitest tests passed. Six Chrome tests passed, including blank Compact Professional creation, mobile layout, offline recovery, save conflicts, axe WCAG-tagged scans, and keyboard dialog navigation. |
| Records and imports | Seven backend tests passed, covering conflicts, variant and revision isolation, exact file bytes, replay, authorization, backup collision handling, DOCX review, and byte-for-byte PDF and DOCX original restoration. Chrome verified that importing a rendered DDG PDF retains its exact source in Original files. |
| Dependencies | npm audit and Python advisory checks reported no known vulnerabilities for the pinned dependency sets. Bundled notice and license inventory generated from the lockfiles and vendored fonts. |
| Project recovery | Git history, source ZIP, Linux x86-64 Lambda ZIP, compiled frontend ZIP, and SHA-256 checksums are preserved locally. The verified Lambda ZIP contains 2,901 files and eight x86-64 ELF extensions. Deployment-specific runtime configuration is generated from stack outputs. |

## Windows preflight

Verified Node.js 22.14.0, npm 10.9.2, Git 2.40.1, AWS CLI 2.34.48 and SAM CLI 1.165.0. Installed signed Python 3.13.13 with approval and created a project virtual environment. SAM's bundled Python also reports 3.13.13 and lacks `venv`. The owner authenticated the local `ddg` profile through AWS console sign-in.

## Acceptance still pending

- Sign in with the linked DDG owner account and run signed-in AWS acceptance, including the Lambda document-import worker.
- Finish the full field/control matrix and assess accessibility beyond the automated dashboard/editor and keyboard-dialog checks. Verify live-account persistence, restore and redeployment acceptance.
- Keep a verified copy of the portable archive in a second independent owner-controlled location. A live second-account exercise requires its own approval.
- The pinned Starlette test client emits one deprecation warning about its test-only HTTP client. It does not affect the Lambda dependency set.


## Backend conversion

The production source now uses nine Python domain functions, a common layer and 40 routes. The local launcher uses the stdlib router. SAM lint passed and ten Linux packages passed source, CRC, size and ELF architecture checks. Final router and browser results are recorded in the phase handoff. Production build, AWS deployment and Linux cold-start acceptance remain owner-controlled release steps.

Final conversion checks passed with 46 backend tests, 14 frontend unit tests and seven Chrome workflows on localhost:3000. All 40 template bindings match the Python routes. SAM lint and ten-artifact verification passed. PowerShell scripts parsed successfully. The production frontend build and AWS/Linux cold-start acceptance remain pending by owner instruction and local runtime availability.
