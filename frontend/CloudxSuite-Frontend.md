# NyayDesk frontend

## Migration status on 13 December 2026

Work from D:\project\NyayDesk\backend. This checkout is in transition. Only the session Lambda has moved to standalone Node.js 24 ESM. The other ten handlers still use Python and their existing contracts. Do not describe the full migration as complete.

The sole application environment file is ignored frontend/.env. npm start runs react-scripts start and calls Cognito, the two REST API stages and signed S3 URLs directly. No local API or storage proxy is part of this workflow. The frontend install helper only copies the PDF worker.

Use REACT_APP_UserPoolId, REACT_APP_ClientId, REACT_APP_BASE_URL, REACT_APP_MSME_PETITIONS_BASE_URL and INLINE_RUNTIME_CHUNK=false. Every REST operation has its own endpoint path variable. See backend/routes.json for the full method, path, variable and planned Lambda folder mapping. Profile routes in that manifest are proposed and have no deployed implementation yet.

Local SAM definitions allow localhost:3000, Netlify and the configured CloudFront origin. Pass CloudFrontOrigin to the MSME stack. Session OPTIONS is public and returns 204. GET uses verified Cognito ID-token claims, aud and sub. Gateway error responses include CORS headers. Browser behavior against AWS remains unverified until these changes are deployed with separate approval.

Existing logical IDs and storage resources are preserved. Never replace or import over existing tables and buckets during code migration. AWS mutations require verified Free account plan, credits, non-root identity, us-east-1 and explicit approval of the concrete deployment plan.

The remaining work includes the other standalone Node handlers, profile operations, domain service extraction, the responsive UI upgrade, operational scripts and full feature preservation checks. Do not remove Python source until its replacement preserves the existing data and concurrency contracts.

- REACT_APP_SESSION_GET uses GET /api/session
- REACT_APP_INVOICES_FETCH uses GET /api/invoices
- REACT_APP_INVOICES_POST uses POST /api/invoices
- REACT_APP_INVOICES_GET uses GET /api/invoices/{invoice_id}
- REACT_APP_INVOICES_UPDATE uses PUT /api/invoices/{invoice_id}
- REACT_APP_INVOICES_DELETE uses DELETE /api/invoices/{invoice_id}
- REACT_APP_INVOICES_DUPLICATE uses POST /api/invoices/{invoice_id}/duplicate
- REACT_APP_INVOICES_COPY_SECTIONS uses POST /api/invoices/{invoice_id}/copy-sections
- REACT_APP_REVISIONS_FETCH uses GET /api/invoices/{invoice_id}/revisions
- REACT_APP_REVISIONS_POST uses POST /api/invoices/{invoice_id}/revisions
- REACT_APP_REVISIONS_GET uses GET /api/invoices/{invoice_id}/revisions/{revision_id}
- REACT_APP_REVISIONS_RESTORE uses POST /api/invoices/{invoice_id}/revisions/{revision_id}/restore
- REACT_APP_ASSETS_FETCH uses GET /api/assets
- REACT_APP_ASSETS_PRESIGNED_URL uses POST /api/assets
- REACT_APP_ASSETS_COMPLETE uses POST /api/assets/{asset_id}/complete
- REACT_APP_ASSETS_DOWNLOAD uses GET /api/assets/{asset_id}/download
- REACT_APP_ASSETS_DELETE uses DELETE /api/assets/{asset_id}
- REACT_APP_PRESETS_FETCH uses GET /api/presets
- REACT_APP_PRESETS_POST uses POST /api/presets
- REACT_APP_PRESETS_DELETE uses DELETE /api/presets/{preset_id}
- REACT_APP_SETTINGS_GET uses GET /api/settings
- REACT_APP_SETTINGS_PUT uses PUT /api/settings
- REACT_APP_EXPORTS_FETCH uses GET /api/invoices/{invoice_id}/exports
- REACT_APP_EXPORTS_PRESIGNED_URL uses POST /api/invoices/{invoice_id}/exports
- REACT_APP_EXPORTS_COMPLETE uses POST /api/invoices/{invoice_id}/exports/{export_id}/complete
- REACT_APP_EXPORTS_DOWNLOAD uses GET /api/invoices/{invoice_id}/exports/{export_id}/download
- REACT_APP_EXPORTS_RENAME uses PATCH /api/invoices/{invoice_id}/exports/{export_id}
- REACT_APP_EXPORTS_DELETE uses DELETE /api/invoices/{invoice_id}/exports/{export_id}
- REACT_APP_ORIGINALS_FETCH uses GET /api/invoices/{invoice_id}/originals
- REACT_APP_ORIGINALS_PRESIGNED_URL uses POST /api/invoices/{invoice_id}/originals
- REACT_APP_ORIGINALS_COMPLETE uses POST /api/invoices/{invoice_id}/originals/{original_id}/complete
- REACT_APP_ORIGINALS_DOWNLOAD uses GET /api/invoices/{invoice_id}/originals/{original_id}/download
- REACT_APP_ORIGINALS_DELETE uses DELETE /api/invoices/{invoice_id}/originals/{original_id}
- REACT_APP_IMPORT_TEXT uses POST /api/import/text
- REACT_APP_IMPORT_FILE uses POST /api/import/file
- REACT_APP_IMPORT_ATTACH uses POST /api/invoices/{invoice_id}/import/{original_id}
- REACT_APP_BACKUP_MANIFEST uses GET /api/backup/manifest
- REACT_APP_BACKUP_COLLECTION uses GET /api/backup/{collection}
- REACT_APP_BACKUP_STAGE uses POST /api/backup/stage
- REACT_APP_BACKUP_RESTORE uses POST /api/backup/restore
- REACT_APP_MAINTENANCE_ABANDONED uses POST /api/maintenance/abandoned-uploads
- REACT_APP_MAINTENANCE_INVOICE uses POST /api/maintenance/invoices/{invoice_id}
- REACT_APP_CASES_FETCH uses GET /api/msmepetitions/cases
- REACT_APP_CASES_POST uses POST /api/msmepetitions/cases
- REACT_APP_CASES_GET uses GET /api/msmepetitions/cases/{case_id}
- REACT_APP_CASES_UPDATE uses PUT /api/msmepetitions/cases/{case_id}
- REACT_APP_CASES_DELETE uses DELETE /api/msmepetitions/cases/{case_id}
- REACT_APP_CASES_BACKUP uses GET /api/msmepetitions/backup
- REACT_APP_CASES_RESTORE uses POST /api/msmepetitions/backup/restore
- REACT_APP_RECOVERIES_FETCH uses GET /api/msmepetitions/recoveries
- REACT_APP_RECOVERIES_POST uses POST /api/msmepetitions/recoveries
- REACT_APP_RECOVERIES_GET uses GET /api/msmepetitions/recoveries/{recovery_id}
- REACT_APP_RECOVERIES_UPDATE uses PUT /api/msmepetitions/recoveries/{recovery_id}
- REACT_APP_RECOVERIES_DELETE uses DELETE /api/msmepetitions/recoveries/{recovery_id}
- REACT_APP_RECOVERIES_BACKUP uses GET /api/msmepetitions/recoveries/backup
- REACT_APP_RECOVERIES_RESTORE uses POST /api/msmepetitions/recoveries/backup/restore
- REACT_APP_PROFILE_IMAGE_PRESIGNED_URL uses POST /api/profile/image/presigned-url
- REACT_APP_PROFILE_IMAGE_FETCH uses GET /api/profile/image
- REACT_APP_PROFILE_IMAGE_SAVE uses PUT /api/profile/image
