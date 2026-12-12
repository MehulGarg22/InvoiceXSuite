// Endpoint paths stay in frontend/.env. Each operation uses a Cognito ID token.
export function joinApiUrl(base: string, path: string) {
  return base.replace(/\/+$/, '') + '/' + path.replace(/^\/+/, '');
}
const operations = () => [
  { method: 'GET', path: '/api/session', configured: process.env.REACT_APP_SESSION_GET },
  { method: 'GET', path: '/api/invoices', configured: process.env.REACT_APP_INVOICES_FETCH },
  { method: 'POST', path: '/api/invoices', configured: process.env.REACT_APP_INVOICES_POST },
  { method: 'GET', path: '/api/invoices/{invoice_id}', configured: process.env.REACT_APP_INVOICES_GET },
  { method: 'PUT', path: '/api/invoices/{invoice_id}', configured: process.env.REACT_APP_INVOICES_UPDATE },
  { method: 'DELETE', path: '/api/invoices/{invoice_id}', configured: process.env.REACT_APP_INVOICES_DELETE },
  { method: 'POST', path: '/api/invoices/{invoice_id}/duplicate', configured: process.env.REACT_APP_INVOICES_DUPLICATE },
  { method: 'POST', path: '/api/invoices/{invoice_id}/copy-sections', configured: process.env.REACT_APP_INVOICES_COPY_SECTIONS },
  { method: 'GET', path: '/api/invoices/{invoice_id}/revisions', configured: process.env.REACT_APP_REVISIONS_FETCH },
  { method: 'POST', path: '/api/invoices/{invoice_id}/revisions', configured: process.env.REACT_APP_REVISIONS_POST },
  { method: 'GET', path: '/api/invoices/{invoice_id}/revisions/{revision_id}', configured: process.env.REACT_APP_REVISIONS_GET },
  { method: 'POST', path: '/api/invoices/{invoice_id}/revisions/{revision_id}/restore', configured: process.env.REACT_APP_REVISIONS_RESTORE },
  { method: 'GET', path: '/api/assets', configured: process.env.REACT_APP_ASSETS_FETCH },
  { method: 'POST', path: '/api/assets', configured: process.env.REACT_APP_ASSETS_PRESIGNED_URL },
  { method: 'POST', path: '/api/assets/{asset_id}/complete', configured: process.env.REACT_APP_ASSETS_COMPLETE },
  { method: 'GET', path: '/api/assets/{asset_id}/download', configured: process.env.REACT_APP_ASSETS_DOWNLOAD },
  { method: 'DELETE', path: '/api/assets/{asset_id}', configured: process.env.REACT_APP_ASSETS_DELETE },
  { method: 'GET', path: '/api/presets', configured: process.env.REACT_APP_PRESETS_FETCH },
  { method: 'POST', path: '/api/presets', configured: process.env.REACT_APP_PRESETS_POST },
  { method: 'DELETE', path: '/api/presets/{preset_id}', configured: process.env.REACT_APP_PRESETS_DELETE },
  { method: 'GET', path: '/api/settings', configured: process.env.REACT_APP_SETTINGS_GET },
  { method: 'PUT', path: '/api/settings', configured: process.env.REACT_APP_SETTINGS_PUT },
  { method: 'GET', path: '/api/invoices/{invoice_id}/exports', configured: process.env.REACT_APP_EXPORTS_FETCH },
  { method: 'POST', path: '/api/invoices/{invoice_id}/exports', configured: process.env.REACT_APP_EXPORTS_PRESIGNED_URL },
  { method: 'POST', path: '/api/invoices/{invoice_id}/exports/{export_id}/complete', configured: process.env.REACT_APP_EXPORTS_COMPLETE },
  { method: 'GET', path: '/api/invoices/{invoice_id}/exports/{export_id}/download', configured: process.env.REACT_APP_EXPORTS_DOWNLOAD },
  { method: 'PATCH', path: '/api/invoices/{invoice_id}/exports/{export_id}', configured: process.env.REACT_APP_EXPORTS_RENAME },
  { method: 'DELETE', path: '/api/invoices/{invoice_id}/exports/{export_id}', configured: process.env.REACT_APP_EXPORTS_DELETE },
  { method: 'GET', path: '/api/invoices/{invoice_id}/originals', configured: process.env.REACT_APP_ORIGINALS_FETCH },
  { method: 'POST', path: '/api/invoices/{invoice_id}/originals', configured: process.env.REACT_APP_ORIGINALS_PRESIGNED_URL },
  { method: 'POST', path: '/api/invoices/{invoice_id}/originals/{original_id}/complete', configured: process.env.REACT_APP_ORIGINALS_COMPLETE },
  { method: 'GET', path: '/api/invoices/{invoice_id}/originals/{original_id}/download', configured: process.env.REACT_APP_ORIGINALS_DOWNLOAD },
  { method: 'DELETE', path: '/api/invoices/{invoice_id}/originals/{original_id}', configured: process.env.REACT_APP_ORIGINALS_DELETE },
  { method: 'POST', path: '/api/import/text', configured: process.env.REACT_APP_IMPORT_TEXT },
  { method: 'POST', path: '/api/import/file', configured: process.env.REACT_APP_IMPORT_FILE },
  { method: 'POST', path: '/api/invoices/{invoice_id}/import/{original_id}', configured: process.env.REACT_APP_IMPORT_ATTACH },
  { method: 'GET', path: '/api/backup/manifest', configured: process.env.REACT_APP_BACKUP_MANIFEST },
  { method: 'GET', path: '/api/backup/{collection}', configured: process.env.REACT_APP_BACKUP_COLLECTION },
  { method: 'POST', path: '/api/backup/stage', configured: process.env.REACT_APP_BACKUP_STAGE },
  { method: 'POST', path: '/api/backup/restore', configured: process.env.REACT_APP_BACKUP_RESTORE },
  { method: 'POST', path: '/api/maintenance/abandoned-uploads', configured: process.env.REACT_APP_MAINTENANCE_ABANDONED },
  { method: 'POST', path: '/api/maintenance/invoices/{invoice_id}', configured: process.env.REACT_APP_MAINTENANCE_INVOICE },
  { method: 'GET', path: '/api/msmepetitions/cases', configured: process.env.REACT_APP_CASES_FETCH },
  { method: 'POST', path: '/api/msmepetitions/cases', configured: process.env.REACT_APP_CASES_POST },
  { method: 'GET', path: '/api/msmepetitions/cases/{case_id}', configured: process.env.REACT_APP_CASES_GET },
  { method: 'PUT', path: '/api/msmepetitions/cases/{case_id}', configured: process.env.REACT_APP_CASES_UPDATE },
  { method: 'DELETE', path: '/api/msmepetitions/cases/{case_id}', configured: process.env.REACT_APP_CASES_DELETE },
  { method: 'GET', path: '/api/msmepetitions/backup', configured: process.env.REACT_APP_CASES_BACKUP },
  { method: 'POST', path: '/api/msmepetitions/backup/restore', configured: process.env.REACT_APP_CASES_RESTORE },
  { method: 'GET', path: '/api/msmepetitions/recoveries', configured: process.env.REACT_APP_RECOVERIES_FETCH },
  { method: 'POST', path: '/api/msmepetitions/recoveries', configured: process.env.REACT_APP_RECOVERIES_POST },
  { method: 'GET', path: '/api/msmepetitions/recoveries/{recovery_id}', configured: process.env.REACT_APP_RECOVERIES_GET },
  { method: 'PUT', path: '/api/msmepetitions/recoveries/{recovery_id}', configured: process.env.REACT_APP_RECOVERIES_UPDATE },
  { method: 'DELETE', path: '/api/msmepetitions/recoveries/{recovery_id}', configured: process.env.REACT_APP_RECOVERIES_DELETE },
  { method: 'GET', path: '/api/msmepetitions/recoveries/backup', configured: process.env.REACT_APP_RECOVERIES_BACKUP },
  { method: 'POST', path: '/api/msmepetitions/recoveries/backup/restore', configured: process.env.REACT_APP_RECOVERIES_RESTORE },
  { method: 'POST', path: '/api/profile/image/presigned-url', configured: process.env.REACT_APP_PROFILE_IMAGE_PRESIGNED_URL },
  { method: 'GET', path: '/api/profile/image', configured: process.env.REACT_APP_PROFILE_IMAGE_FETCH },
  { method: 'PUT', path: '/api/profile/image', configured: process.env.REACT_APP_PROFILE_IMAGE_SAVE },
];
export function endpoint(base: string, method: string, path: string) {
  const [pathname, ...query] = path.split('?');
  const parts = pathname.split('/');
  for (const route of operations().sort((a,b) => Number(a.path.includes('{')) - Number(b.path.includes('{')))) {
    if (route.method !== method) continue;
    const segments = route.path.split('/');
    const values = new Map<string,string>();
    if (segments.length !== parts.length || !segments.every((segment, i) => {
      if (!segment.startsWith('{')) return segment === parts[i];
      values.set(segment, parts[i]);
      return Boolean(parts[i]);
    })) continue;
    if (!route.configured) throw new Error('Configure endpoint ' + route.method + ' ' + route.path);
    const target = route.configured.split('/').map(part => values.get(part) ?? part).join('/');
    if (!target.startsWith('/api/') || target.includes('..') || target.includes('\\')) throw new Error('Invalid API endpoint.');
    return joinApiUrl(base, target) + (query.length ? '?' + query.join('?') : '');
  }
  throw new Error('Unknown API operation.');
}
