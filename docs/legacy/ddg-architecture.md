# Architecture and API

The React/TypeScript CRA frontend is distributed through CloudFront using private S3 and origin access control. Hash routes keep navigation within the static shell. Hashed assets under static/ use long cache lifetimes. The HTML and PDF worker revalidate. REACT_APP variables supply public Cognito and API settings before the manual production build. React PDF produces each Blob and PDF.js displays its exact bytes.

API Gateway routes 40 explicit operations to nine Python 3.13 x86-64 domain Lambdas with separate roles and seven-day log groups. A shared layer contains Pydantic models, storage, file operations and bounded import logic. API Gateway verifies JWT issuer and client audience. Each handler checks token type, expiration, client_id and the authorized subject. The private sign-in form uses Cognito USER_SRP_AUTH, first-login password changes and session refresh. The sign-in subject maps to the stable workspace storage owner. DynamoDB stores records and private S3 stores original documents, PDFs and photos. Local development uses the same handlers through backend/local_server.py on IPv4 loopback port 8000. The old service under backend/tests/legacy_ddg serves as a test oracle.

## Records and consistency

| Partition key | Sort key | Record |
| --- | --- | --- |
| `USER#<workspace-owner-sub>` | `RESUME#<id>` | Editable draft including master reference and concurrency version |
| Same | `REVISION#<resume>#<id>` | Immutable schema, template, renderer, content, and design snapshot |
| Same | `EXPORT#<resume>#<id>` | Filename, label, PDF size, page count, SHA-256, revision ID, upload status |
| Same | `ORIGINAL#<resume>#<id>` | Original filename, media type, size, SHA-256 and upload status |
| Same | `ASSET#<id>` | Immutable photo ID, hash, media type, size, status |
| Same | `PRESET#<id>` | Named design and template |
| Same | `SETTINGS` | Appearance and library layout |
| Same | `RESTORE#<file-record-key>` | Temporary restore upload registration |

Records are limited to 320 KiB of UTF-8 JSON plus DynamoDB keys and numeric version. Queries use sort-key prefixes and opaque-to-the-UI continuation values. Save operations use conditional version checks. Save conflicts are visible, with the option to keep locally recovered content or reload the cloud draft. The browser scopes Cognito sessionStorage by app client. It keeps unsaved edits in workspace-scoped storage and clears those recovery keys on sign-out.

Presigned upload URLs expire after three minutes and use a unique key, signed size/type/SHA-256, and an enforced create-only write. Completion checks current size, checksum and file signature. Failed uploads can be retried with the same ID and bytes. Stored object paths derive from owner, record ID, and media type. Photos referenced by drafts and revisions are retained. Completed archived PDFs preserve their original bytes and have independently editable labels.

Imports are capped at 2 MiB and use a subprocess with a bounded duration, PDF page/stream limits, and DOCX central directory checks. Lambda additionally limits subprocess memory and CPU. Import retains unclassified source text and requires review before applying results. PDF image-only content can be entered manually or pasted from another source.

Backup restoration checks archive paths, record references, limits, IDs, and checksums. Files are staged in S3 first. The API validates every staged object before applying the metadata atomically in DynamoDB. The bundled restore path accepts up to 85 records, a 1.75 MB manifest, a 64 MiB ZIP, and 96 MiB of expanded data. Merge preserves current matching records. Replace applies incoming drafts and settings to matching IDs. Revisions and exported object bytes remain immutable. The backup never assigns ownership from archive data.

## API routes

In AWS, use the base URL from the `DDGApiUrl` CloudFormation output. Every operation below requires the DDG owner's Cognito access token in the `Authorization: Bearer <token>` header. API Gateway handles browser preflight requests for the configured CloudFront origin. The local router serves the same API at http://localhost:8000.

### Session

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/api/session` | Check the signed-in owner |

### Resume drafts and variants

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/api/resumes` | List resume drafts |
| `POST` | `/api/resumes` | Create a draft |
| `GET` | `/api/resumes/{resume_id}` | Open a draft |
| `PUT` | `/api/resumes/{resume_id}` | Save changes to a draft |
| `DELETE` | `/api/resumes/{resume_id}` | Delete a draft |
| `POST` | `/api/resumes/{resume_id}/duplicate` | Duplicate as a copy or variant |
| `POST` | `/api/resumes/{resume_id}/copy-sections` | Copy selected sections |

### Saved revisions

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/api/resumes/{resume_id}/revisions` | List saved revisions |
| `POST` | `/api/resumes/{resume_id}/revisions` | Save a revision |
| `GET` | `/api/resumes/{resume_id}/revisions/{revision_id}` | Read a revision |
| `POST` | `/api/resumes/{resume_id}/revisions/{revision_id}/restore` | Restore a revision to the draft |

### Archived PDF exports

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/api/resumes/{resume_id}/exports` | List archived PDFs |
| `POST` | `/api/resumes/{resume_id}/exports` | Start a PDF upload |
| `POST` | `/api/resumes/{resume_id}/exports/{export_id}/complete` | Verify and complete the PDF upload |
| `GET` | `/api/resumes/{resume_id}/exports/{export_id}/download` | Get a PDF download URL |
| `PATCH` | `/api/resumes/{resume_id}/exports/{export_id}` | Rename a saved PDF |
| `DELETE` | `/api/resumes/{resume_id}/exports/{export_id}` | Delete a saved PDF |

### Original documents

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/api/resumes/{resume_id}/originals` | List original documents |
| `POST` | `/api/resumes/{resume_id}/originals` | Start an original upload |
| `POST` | `/api/resumes/{resume_id}/originals/{original_id}/complete` | Verify and complete the original upload |
| `GET` | `/api/resumes/{resume_id}/originals/{original_id}/download` | Get an original download URL |
| `DELETE` | `/api/resumes/{resume_id}/originals/{original_id}` | Delete an original document |

### Photo uploads

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/api/assets` | List photos |
| `POST` | `/api/assets` | Start a photo upload |
| `POST` | `/api/assets/{asset_id}/complete` | Verify and complete the photo upload |
| `GET` | `/api/assets/{asset_id}/download` | Get a photo download URL |
| `DELETE` | `/api/assets/{asset_id}` | Delete a pending photo upload |

### Design presets and library settings

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/api/presets` | List design presets |
| `POST` | `/api/presets` | Save a design preset |
| `DELETE` | `/api/presets/{preset_id}` | Delete a design preset |
| `GET` | `/api/settings` | Read library settings |
| `PUT` | `/api/settings` | Save library settings |

### Resume import

| Method | Path | Purpose |
| --- | --- | --- |
| `POST` | `/api/import/text` | Review pasted resume text |
| `POST` | `/api/import/file` | Review an uploaded PDF or DOCX |

### Backup and maintenance

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/api/backup/manifest` | Read backup metadata |
| `GET` | `/api/backup/{collection}` | List records in a backup collection |
| `POST` | `/api/backup/stage` | Stage a file for restore |
| `POST` | `/api/backup/restore` | Restore a backup |
| `POST` | `/api/maintenance/abandoned-uploads` | Clean up abandoned uploads |

The backup collections are `resumes`, `revisions`, `exports`, `originals`, `assets`, and `presets`.

List responses contain `items` and `cursor`. Errors include a brief message and may include validation paths. File transport routes exist only in the local server.
