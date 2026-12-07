import { expect, test, type Route } from '@playwright/test';
import { deflateSync } from 'node:zlib';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { execFileSync } from 'node:child_process';
import { assetSchema, invoiceSchema, newDraft, settingsSchema } from '../src/models/invoice';


function brandedPdf() {
  const stream = (dictionary: string, data: Buffer) => Buffer.concat([Buffer.from('<< ' + dictionary + ' /Length ' + data.length + ' >>\nstream\n'), data, Buffer.from('\nendstream')]);
  const logo = Buffer.alloc(8 * 8 * 3); for (let i = 0; i < logo.length; i += 3) { logo[i] = 30; logo[i + 1] = 90; logo[i + 2] = 220; }
  const signature = Buffer.alloc(80 * 20 * 3), alpha = Buffer.alloc(80 * 20);
  for (let x = 0; x < 80; x++) { const y = Math.round(9 + 6 * Math.sin(x / 8)); alpha[y * 80 + x] = 255; alpha[(y + 1) * 80 + x] = 255; }
  const objects = [
    Buffer.from('<< /Type /Catalog /Pages 2 0 R >>'),
    Buffer.from('<< /Type /Pages /Kids [3 0 R] /Count 1 >>'),
    Buffer.from('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R >> /XObject << /Logo 5 0 R /Signature 6 0 R >> >> /Contents 8 0 R >>'),
    Buffer.from('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'),
    stream('/Type /XObject /Subtype /Image /Width 8 /Height 8 /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /FlateDecode', deflateSync(logo)),
    stream('/Type /XObject /Subtype /Image /Width 80 /Height 20 /ColorSpace /DeviceRGB /BitsPerComponent 8 /SMask 7 0 R /Filter /FlateDecode', deflateSync(signature)),
    stream('/Type /XObject /Subtype /Image /Width 80 /Height 20 /ColorSpace /DeviceGray /BitsPerComponent 8 /Filter /FlateDecode', deflateSync(alpha)),
    stream('', Buffer.from('q 60 0 0 60 40 720 cm /Logo Do Q\nBT /F1 18 Tf 40 680 Td (Example Firm) Tj ET\nq 120 0 0 30 50 100 cm /Signature Do Q\n0 0 1 RG 40 80 m 120 90 l 150 78 l S\n')),
  ];
  const chunks = [Buffer.from('%PDF-1.7\n')], offsets = [0]; let offset = chunks[0].length;
  objects.forEach((object, index) => { offsets.push(offset); const chunk = Buffer.concat([Buffer.from((index + 1) + ' 0 obj\n'), object, Buffer.from('\nendobj\n')]); chunks.push(chunk); offset += chunk.length; });
  chunks.push(Buffer.from('xref\n0 ' + (objects.length + 1) + '\n0000000000 65535 f \n' + offsets.slice(1).map(value => String(value).padStart(10, '0') + ' 00000 n \n').join('') + 'trailer\n<< /Size ' + (objects.length + 1) + ' /Root 1 0 R >>\nstartxref\n' + offset + '\n%%EOF'));
  return Buffer.concat(chunks);
}

for (const mobile of [false, true]) test.describe(mobile ? 'android' : 'desktop', () => {
test.use({ viewport: mobile ? { width: 393, height: 851 } : { width: 1440, height: 1000 }, isMobile: mobile, hasTouch: mobile });
test('imports PDF branding, captures vector artwork, saves custom columns before export, and blocks conflicts', async ({ page }, info) => {
  let invoice = invoiceSchema.parse({ ...newDraft(), id: 'workflow-test', version: 1, createdAt: '2026-12-07T00:00:00Z', updatedAt: '2026-12-07T00:00:00Z',
    snapshot: { issuer: { businessName: 'Example Firm' }, recipient: { clientName: 'Example Client' }, lineItems: [{ id: 'row', particular: 'Service', amount: '100.00' }] } });
  const assetRecords = new Map<string, ReturnType<typeof assetSchema.parse>>(), bytes = new Map<string, Buffer>();
  const saved: typeof invoice[] = []; let failSave = false;
  const storageUrl = (id: string) => 'https://invoice-ledger-data-test.s3.us-east-1.amazonaws.com/users/synthetic-test-owner/assets/' + id + '.png';
  const storage = async (route: Route) => {
    const id = new URL(route.request().url()).pathname.split('/').pop()!.replace(/\.png$/, '');
    expect(route.request().headers().authorization).toBeUndefined();
    const headers = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET, PUT, OPTIONS', 'Access-Control-Allow-Headers': '*' };
    if (route.request().method() === 'OPTIONS') { await route.fulfill({ status: 204, headers }); return; }
    if (route.request().method() === 'PUT') { bytes.set(id, route.request().postDataBuffer()!); await route.fulfill({ status: 200, headers }); }
    else await route.fulfill({ contentType: 'image/png', body: bytes.get(id)!, headers });
  };
  await page.route('**/__invoice-ledger/storage/**', storage);
  await page.route('https://invoice-ledger-data-test.s3.us-east-1.amazonaws.com/**', storage);
  await page.route('**/api/**', async route => {
    const request = route.request(), pathname = new URL(request.url()).pathname;
    let body: unknown;
    if (pathname === '/api/session') body = { owner: 'synthetic-test-owner' };
    else if (pathname === '/api/settings') body = settingsSchema.parse({});
    else if (pathname === '/api/invoices') body = { items: [invoice], cursor: null };
    else if (pathname === '/api/invoices/workflow-test') {
      if (request.method() === 'PUT') {
        const payload = request.postDataJSON(); expect(payload.version).toBe(invoice.version);
        if (failSave) { invoice = { ...invoice, version: invoice.version + 1 }; await route.fulfill({ status: 409, json: { detail: 'Changed elsewhere.' } }); return; }
        invoice = invoiceSchema.parse({ ...invoice, ...payload.draft, version: invoice.version + 1 }); saved.push(invoice);
      }
      body = invoice;
    } else if (/\/import\//.test(pathname)) body = {
      original: { schemaVersion: 1, id: 'source', invoiceId: invoice.id, kind: 'original', filename: 'branding.pdf', size: 1000, mime: 'application/pdf', checksum: 'a'.repeat(64), status: 'complete', createdAt: invoice.createdAt, storageKey: 'originals/source.pdf' },
      review: { issuer: {}, recipient: {}, metadata: {}, lineItems: [], warnings: [], unclassified: [] },
    };
    else if (pathname === '/api/assets' && request.method() === 'POST') {
      const payload = request.postDataJSON();
      const asset = assetSchema.parse({ ...payload, status: 'pending', createdAt: invoice.createdAt, storageKey: 'assets/' + payload.id + '.png' }); assetRecords.set(asset.id, asset);
      body = { record: asset, upload: { url: storageUrl(asset.id), headers: { 'Content-Type': 'image/png', 'If-None-Match': '*' } } };
    } else if (/\/assets\/[^/]+\/complete$/.test(pathname)) {
      const id = pathname.split('/')[3], asset = { ...assetRecords.get(id)!, status: 'complete' as const }; assetRecords.set(id, asset); body = asset;
    } else if (/\/assets\/[^/]+\/download$/.test(pathname)) body = { url: storageUrl(pathname.split('/')[3]) };
    else body = { items: [], cursor: null };
    await route.fulfill({ json: body });
  });
  await page.goto('/#/invoices/workflow-test');
  await expect(page.getByRole('heading', { name: invoice.name, exact: true })).toBeVisible();
  await expect(page.getByLabel('Tax rate %')).toHaveCount(0);
  await page.getByRole('button', { name: 'Import', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Import document content' });
  await dialog.getByLabel('Attach a PDF, DOCX or text file').setInputFiles({ name: 'branding.pdf', mimeType: 'application/pdf', buffer: brandedPdf() });
  await expect(dialog.getByRole('heading', { name: 'Extracted images' })).toBeVisible({ timeout: 30000 });
  await expect(dialog.getByLabel('Use image 1 as')).toBeVisible();
  await expect(dialog.getByLabel('Use image 2 as')).toBeVisible();
  await dialog.getByLabel('Use image 1 as').selectOption('logo');
  await dialog.getByText('Capture a logo or signature from the PDF', { exact: true }).click();
  await expect(dialog.getByRole('button', { name: 'Add selected region' })).toBeEnabled({ timeout: 30000 });
  await dialog.getByLabel('Capture left %').fill('5'); await dialog.getByLabel('Capture top %').fill('85');
  await dialog.getByLabel('Capture width %').fill('35'); await dialog.getByLabel('Capture height %').fill('10');
  await dialog.getByRole('button', { name: 'Add selected region' }).click();
  await dialog.getByLabel('Use image 3 as').selectOption('signature');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: info.outputPath('image-review.png'), fullPage: true });
  await dialog.getByRole('button', { name: 'Apply reviewed fields' }).click();
  await expect(dialog).not.toBeVisible();
  expect(assetRecords.size).toBe(2); expect(bytes.size).toBe(2);
  await page.getByLabel('New column name').fill('Matter reference');
  await page.getByRole('button', { name: 'Add column', exact: true }).click();
  await page.getByRole('group', { name: 'Item 1', exact: true }).getByLabel('Matter reference').fill('CASE-42');
  await page.getByRole('button', { name: 'Export', exact: true }).click();
  const exportDialog = page.getByRole('dialog', { name: 'Export PDF' });
  await expect(exportDialog).toBeVisible(); expect(saved).toHaveLength(1);
  expect(saved[0].snapshot.logoAssetId).toBeTruthy(); expect(saved[0].snapshot.signatureAssetId).toBeTruthy();
  expect(Object.values(saved[0].snapshot.lineItems[0].customValues!)).toContain('CASE-42');
  await expect(exportDialog.getByRole('button', { name: 'Download PDF' })).toBeEnabled();
  const download = page.waitForEvent('download'); await exportDialog.getByRole('button', { name: 'Download PDF' }).click();
  const output = await download; const data = readFileSync((await output.path())!); writeFileSync(info.outputPath('export.pdf'), data);
  // PDF-REPORT-START
  const report = JSON.parse(execFileSync(resolve(__dirname, '..', '..', 'backend', '.venv', process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python'), ['-B', '-c', 'import sys,io,json\nfrom pypdf import PdfReader\nr=PdfReader(io.BytesIO(sys.stdin.buffer.read()))\nprint(json.dumps({"text":"\\n".join(p.extract_text() for p in r.pages),"images":sum(len(p.images) for p in r.pages)}))'], { input: data }).toString());
  expect(report.text.replace(/\s+/g, ' ')).toContain('Matter reference'); expect(report.text).toContain('CASE-42'); expect(report.images).toBeGreaterThanOrEqual(2);
  // PDF-REPORT-END
  await exportDialog.getByRole('button', { name: 'Close dialog' }).click();
  await page.getByLabel('Document name', { exact: true }).fill('Unsaved conflict test'); failSave = true;
  await page.getByRole('button', { name: 'Export', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Resolve conflict', exact: true })).toBeVisible();
  await expect(page.getByRole('dialog', { name: 'Export PDF' })).toHaveCount(0);
});

});
