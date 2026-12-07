import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { unzipSync } from 'fflate';
import { newDraft, templateIds } from '../src/models/invoice';

const python = resolve(__dirname, '..', '..', 'backend', '.venv', process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python');
function runPython(code: string, input?: Buffer | string) {
  return execFileSync(python, ['-B', '-c', code], { input });
}
function pdfReport(bytes: Buffer) {
  return JSON.parse(runPython(
    'import io,sys,json\nfrom pypdf import PdfReader\nr=PdfReader(io.BytesIO(sys.stdin.buffer.read()))\nprint(json.dumps([{"text":p.extract_text(),"width":float(p.mediabox.width),"height":float(p.mediabox.height),"links":len(p.get("/Annots",[])),"images":len(p.images),"grid":sum(operator in (b"re",b"l") for _,operator in p.get_contents().operations)} for p in r.pages]))',
    bytes
  ).toString('utf8')) as { text: string; width: number; height: number; links: number; images: number; grid: number }[];
}

const viewer = (p: Page) => p.getByRole('region', { name: 'PDF preview' });
async function dashboard(page: Page) {
  await page.goto('/#/dashboard');
  await expect(page.getByRole('heading', { name: 'Documents', exact: true })).toBeVisible({ timeout: 45_000 });
}
async function create(page: Page, name: string) {
  await dashboard(page);
  await page.getByRole('button', { name: 'New invoice / bill' }).click();
  const dialog = page.getByRole('dialog', { name: 'New invoice / bill' });
  await expect(dialog.getByLabel('Template')).toHaveValue('advocate-expense-bill');
  await dialog.getByLabel('Document name').fill(name);
  await dialog.getByRole('button', { name: 'Create document' }).click();
  await expect(page.getByRole('heading', { name, exact: true })).toBeVisible({ timeout: 25_000 });
  return page.url().split('/').pop()!;
}
async function details(page: Page, name: string) {
  const summary = page.locator('summary').filter({ hasText: new RegExp('^' + name + '$') });
  await summary.evaluate(node => { if (node.parentElement instanceof HTMLDetailsElement) node.parentElement.open = true; });
}
async function row(page: Page, index: number, party: string, detail: string, amount: string) {
  await page.getByRole('button', { name: 'Add line item' }).click();
  const item = page.getByRole('group', { name: 'Item ' + index, exact: true });
  await item.getByLabel('Party name').fill(party);
  await item.getByLabel('Particular').fill(detail);
  await item.getByLabel('Amount override').fill(amount);
  return item;
}
async function download(page: Page, button: Locator) {
  const event = page.waitForEvent('download', { timeout: 40_000 });
  await button.click();
  const file = await event;
  return readFile((await file.path())!);
}
async function openExport(page: Page) {
  await page.getByRole('button', { name: 'Export', exact: true }).click();
  return page.getByRole('dialog', { name: 'Export PDF' });
}
async function close(dialog: Locator) { await dialog.getByRole('button', { name: 'Close dialog' }).click(); }

test('default expense bill renders a searchable A4 grid and switches across all six templates', async ({ page }) => {
  await create(page, 'PDF regression');
  await details(page, 'Issuer');
  await page.getByLabel('Business name').fill('Example Issuer');
  await page.getByLabel('Designation', { exact: true }).fill('Advocate');
  await page.getByLabel('Email', { exact: true }).filter({ visible: true }).first().fill('sample@example.com');
  await details(page, 'Recipient');
  await page.getByLabel('Client name').fill('Example Client');
  await row(page, 1, 'Sample Publisher', 'Publication expense', '275.25');
  const second = await row(page, 2, 'Example Printing', 'Printing expense', '124.75');
  await second.getByLabel('Start on a new page').check();

  await expect(viewer(page).getByText('1 / 2', { exact: true }).first()).toBeVisible({ timeout: 40_000 });
  await expect(viewer(page).getByText('Publication expense', { exact: true })).toBeAttached();
  await viewer(page).getByRole('button', { name: 'Next page' }).click();
  await expect(viewer(page).getByText('Printing expense', { exact: true })).toBeAttached();
  const saveButton = page.getByRole('button', { name: 'Save', exact: true });
  const exportButton = page.getByRole('button', { name: 'Export', exact: true });
  await expect(saveButton).toHaveCSS('position', 'fixed').catch(() => undefined);
  const actionsRegion = page.getByRole('region', { name: 'Save and export' });
  await expect(actionsRegion).toHaveCSS('position', 'fixed');
  const [saveBox, exportBox] = await Promise.all([saveButton.boundingBox(), exportButton.boundingBox()]);
  const viewport = page.viewportSize()!;
  expect(saveBox && exportBox && saveBox.x > viewport.width * 0.7 && exportBox.x > viewport.width * 0.7).toBe(true);
  await saveButton.click();
  await expect(page.getByText('Changes saved.')).toBeVisible();
  await page.getByRole('button', { name: 'Dismiss notification' }).click();
  await expect(page.getByText('Changes saved.')).toHaveCount(0);
  let dialog = await openExport(page);
  const pages = pdfReport(await download(page, dialog.getByRole('button', { name: 'Download PDF', exact: true })));
  expect(pages).toHaveLength(2);
  expect(pages[0].width).toBeCloseTo(595.28, 0);
  expect(pages[0].height).toBeCloseTo(841.89, 0);
  expect(pages[0].text).toMatch(/S\.No[\s\S]*Party Name[\s\S]*Particular[\s\S]*Amount/);
  expect(pages[0].grid).toBeGreaterThan(12);
  expect(pages[0].links).toBeGreaterThan(0);
  expect(pages[1].text).toContain('Four Hundred Only');
  await close(dialog);
  await page.getByRole('tab', { name: 'Design', exact: true }).click();
  for (const template of templateIds.slice(1)) {
    await page.getByRole('combobox', { name: 'Template', exact: true }).selectOption({ value: template });
    dialog = await openExport(page);
    const bytes = await download(page, dialog.getByRole('button', { name: 'Download PDF', exact: true }));
    const text = pdfReport(bytes).map(item => item.text).join('\n');
    expect(text).toContain('Publication expense');
    expect(text).toContain('400.00');
    await close(dialog);
  }
  await page.getByRole('combobox', { name: 'Page size', exact: true }).selectOption({ value: 'LETTER' });
  dialog = await openExport(page);
  expect(pdfReport(await download(page, dialog.getByRole('button', { name: 'Download PDF' })))[0].width).toBe(612);
});

function image(red: number, green: number, blue: number) {
  return runPython(
    'import struct,sys,zlib\np=bytes(map(int,sys.stdin.read().split()))\ndef c(t,d):return struct.pack(">I",len(d))+t+d+struct.pack(">I",zlib.crc32(t+d))\nsys.stdout.buffer.write(b"\\x89PNG\\r\\n\\x1a\\n"+c(b"IHDR",struct.pack(">IIBBBBB",2,2,8,2,0,0,0))+c(b"IDAT",zlib.compress((b"\\0"+p*2)*2))+c(b"IEND",b""))',
    red + ' ' + green + ' ' + blue,
  );
}
test('uploads and renders all three branding images, then reuses a saved image', async ({ page }) => {
  await create(page, 'Branding regression');
  await details(page, 'Branding');
  for (const [kind, rgb] of [['logo', [35, 110, 90]], ['signature', [43, 58, 140]], ['stamp', [150, 50, 72]]] as const) {
    await page.getByLabel('Upload ' + kind).setInputFiles({ name: 'sample-' + kind + '.png', mimeType: 'image/png', buffer: image(rgb[0], rgb[1], rgb[2]) });
    await expect(page.getByAltText('Selected ' + kind)).toBeVisible({ timeout: 25_000 });
  }
  const saveButton = page.getByRole('button', { name: 'Save', exact: true });
  const exportButton = page.getByRole('button', { name: 'Export', exact: true });
  await expect(saveButton).toHaveCSS('position', 'fixed').catch(() => undefined);
  const actionsRegion = page.getByRole('region', { name: 'Save and export' });
  await expect(actionsRegion).toHaveCSS('position', 'fixed');
  const [saveBox, exportBox] = await Promise.all([saveButton.boundingBox(), exportButton.boundingBox()]);
  const viewport = page.viewportSize()!;
  expect(saveBox && exportBox && saveBox.x > viewport.width * 0.7 && exportBox.x > viewport.width * 0.7).toBe(true);
  await saveButton.click();
  await expect(page.getByText('Changes saved.')).toBeVisible();
  await page.getByRole('button', { name: 'Dismiss notification' }).click();
  await expect(page.getByText('Changes saved.')).toHaveCount(0);
  await page.getByRole('tab', { name: 'Design', exact: true }).click();
  await page.getByRole('textbox', { name: 'Preset name' }).fill('Sample branding');
  await page.getByRole('button', { name: 'Save brand preset' }).click();
  await expect(page.getByText('Brand preset saved.')).toBeVisible();
  const dialog = await openExport(page);
  const pages = pdfReport(await download(page, dialog.getByRole('button', { name: 'Download PDF' })));
  expect(pages.reduce((count, item) => count + item.images, 0)).toBeGreaterThanOrEqual(3);
  await close(dialog);
  await create(page, 'Reused logo');
  await details(page, 'Branding');
  await page.getByLabel('Saved logo').selectOption({ label: 'sample-logo.png' });
  await expect(page.getByAltText('Selected logo')).toBeVisible();
  await page.getByRole('tab', { name: 'Design', exact: true }).click();
  await page.locator('.attachment').filter({ hasText: 'Sample branding' }).getByRole('button', { name: 'Apply', exact: true }).click();
  await expect(page.getByText('Brand preset applied.')).toBeVisible();
  await page.getByRole('tab', { name: 'Content', exact: true }).click();
  await details(page, 'Branding');
  await expect(page.getByAltText('Selected signature')).toBeVisible();
  await expect(page.getByAltText('Selected stamp')).toBeVisible();
});

function inputFixtures() {
  const docx = runPython('import io,sys\nfrom docx import Document\nd=Document();d.add_paragraph("Issuer: Example Office");d.add_paragraph("To: Sample Client");d.add_paragraph("Total: 42.00");buf=io.BytesIO();d.save(buf);sys.stdout.buffer.write(buf.getvalue())');
  const pdf = runPython('import sys\nfrom pypdf import PdfWriter\nfrom pypdf.generic import NameObject as N, DictionaryObject as D, DecodedStreamObject\nw=PdfWriter();p=w.add_blank_page(300,400)\np[N("/Resources")]=D({N("/Font"):D({N("/F1"):D({N("/Type"):N("/Font"),N("/Subtype"):N("/Type1"),N("/BaseFont"):N("/Helvetica")})})})\ns=DecodedStreamObject();s.set_data(b"BT /F1 12 Tf 20 360 Td (Issuer: Example Office) Tj 0 -20 Td (Total: 42.00) Tj ET")\np[N("/Contents")]=w._add_object(s);w.write(sys.stdout.buffer)');
  return { docx, pdf };
}

test('imports text, DOCX and PDF, preserves originals, and retries an exact PDF archive', async ({ page }) => {
  await create(page, 'Import and archive');
  const { docx, pdf } = inputFixtures();
  const open = async () => {
    await page.getByRole('button', { name: 'Import', exact: true }).click();
    return page.getByRole('dialog', { name: 'Import document content' });
  };
  let dialog = await open();
  await dialog.getByLabel('Paste source text').fill('Issuer: Example Office\nExpenses\n1 | Example Party | Research expense | 42.00\nTotal: 42.00\nOther detail');
  await dialog.getByRole('button', { name: 'Review text' }).click();
  await expect(dialog.getByText('Research expense', { exact: true })).toBeVisible();
  await expect(dialog.getByText('Other detail', { exact: true })).toBeVisible();
  await dialog.getByRole('button', { name: 'Apply reviewed fields' }).click();
  for (const [name, mime, buffer] of [['fixture.pdf', 'application/pdf', pdf],
    ['fixture.docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', docx]] as const) {
    dialog = await open();
    await dialog.getByLabel('Attach a PDF, DOCX or text file').setInputFiles({ name, mimeType: mime, buffer });
    await expect(dialog.getByText('Original attached: ' + name)).toBeVisible({ timeout: 25_000 });
    await expect(dialog.getByText('Extracted total: 42.00', { exact: false })).toBeVisible();
    await close(dialog);
  }
  dialog = await openExport(page);
  const exact = await download(page, dialog.getByRole('button', { name: 'Download PDF' }));
  let abortOnce = true;
  await page.route('**/api/development/files/**', route => {
    if (route.request().method() === 'PUT' && abortOnce) { abortOnce = false; return route.abort(); }
    return route.continue();
  });
  await dialog.getByLabel('Archive label').fill('Sample PDF');
  await dialog.getByRole('button', { name: 'Save exact PDF to archive' }).click();
  await expect(dialog.getByRole('button', { name: 'Retry archive upload' })).toBeVisible({ timeout: 25_000 });
  await dialog.getByRole('button', { name: 'Retry archive upload' }).click();
  await expect(dialog.getByText('PDF archived.')).toBeVisible({ timeout: 25_000 });
  await close(dialog);

  await page.getByRole('button', { name: 'History', exact: true }).click();
  dialog = page.getByRole('dialog', { name: 'Document history' });
  expect(await download(page, dialog.getByRole('button', { name: 'Download PDF', exact: true }))).toEqual(exact);
  for (const [name, buffer] of [['fixture.pdf', pdf], ['fixture.docx', docx]] as const) {
    const attachment = dialog.locator('.attachment').filter({ hasText: name });
    expect(await download(page, attachment.getByRole('button', { name: 'Download original' }))).toEqual(buffer);
  }
  await dialog.getByRole('button', { name: 'Rename', exact: true }).click();
  await dialog.getByLabel('New archive label').fill('Retitled archive');
  await dialog.getByRole('button', { name: 'Save label' }).click();
  await expect(dialog.getByText('Retitled archive')).toBeVisible();
  await dialog.getByRole('button', { name: 'Delete PDF' }).click();
  await dialog.getByRole('button', { name: 'Confirm delete' }).click();
  await expect(dialog.getByText('File deleted.')).toBeVisible();
});


test('keeps immutable revisions and recovers a local draft from a 409 and offline edits', async ({ page, context }) => {
  const invoiceId = await create(page, 'Versioned document');
  const path = '/api/invoices/' + invoiceId;
  await row(page, 1, 'Example Party', 'First saved revision', '42.00');
  await details(page, 'Document actions');
  await page.getByRole('button', { name: 'Save revision', exact: true }).click();
  await expect(page.getByText('Revision saved.')).toBeVisible();
  const revisions = await (await page.request.get(path + '/revisions')).json();
  const revisionId = revisions.items[0].id;

  await context.setOffline(true);
  await page.getByLabel('Document name', { exact: true }).fill('Recovered offline note');
  await expect(page.getByText('Offline • edits stored locally')).toBeVisible();
  await expect.poll(() => page.evaluate(() => Object.keys(localStorage).some(key =>
    key.startsWith('invoice-ledger:draft:') && JSON.parse(localStorage.getItem(key) ?? '{}').draft?.name === 'Recovered offline note')
  )).toBe(true);
  await context.setOffline(false);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Recovered offline note' })).toBeVisible({ timeout: 25_000 });

  const document = await (await page.request.get(path)).json();
  const remote = newDraft();
  remote.name = 'Remote edit';
  const changed = await page.request.put(path, { data: { version: document.version, draft: remote } });
  expect(changed.ok()).toBe(true);
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await page.getByRole('button', { name: 'Resolve conflict' }).click();
  const conflict = page.getByRole('dialog', { name: 'Resolve save conflict' });
  await expect(conflict.getByText(/Remote edit/)).toBeVisible();
  await conflict.getByRole('button', { name: 'Keep my edits and review before saving' }).click();
  const saveButton = page.getByRole('button', { name: 'Save', exact: true });
  const exportButton = page.getByRole('button', { name: 'Export', exact: true });
  await expect(saveButton).toHaveCSS('position', 'fixed').catch(() => undefined);
  const actionsRegion = page.getByRole('region', { name: 'Save and export' });
  await expect(actionsRegion).toHaveCSS('position', 'fixed');
  const [saveBox, exportBox] = await Promise.all([saveButton.boundingBox(), exportButton.boundingBox()]);
  const viewport = page.viewportSize()!;
  expect(saveBox && exportBox && saveBox.x > viewport.width * 0.7 && exportBox.x > viewport.width * 0.7).toBe(true);
  await saveButton.click();
  await expect(page.getByText('Changes saved.')).toBeVisible();
  await page.getByRole('button', { name: 'Dismiss notification' }).click();
  await expect(page.getByText('Changes saved.')).toHaveCount(0);

  await page.getByRole('button', { name: 'History', exact: true }).click();
  const history = page.getByRole('dialog', { name: 'Document history' });
  await history.getByRole('button', { name: 'Restore revision', exact: true }).click();
  await history.getByRole('button', { name: 'Confirm revision restore' }).click();
  await expect(page.getByRole('textbox', { name: 'Particular', exact: true })).toHaveValue('First saved revision');
  const revision = await (await page.request.get(path + '/revisions/' + revisionId)).json();
  expect(revision.snapshot.lineItems[0].particular).toBe('First saved revision');
  const replaceImmutable = await page.request.post(path + '/revisions', { data: {
    id: revisionId, name: 'Attempted overwrite', snapshot: remote.snapshot,
  } });
  expect(replaceImmutable.status()).toBe(409);
});

test('exports a private ZIP and distinguishes atomic merge from replace', async ({ page }) => {
  const invoiceId = await create(page, 'Backup source');
  await row(page, 1, 'Backup Party', 'Archived statement', '42.00');
  const saveButton = page.getByRole('button', { name: 'Save', exact: true });
  const exportButton = page.getByRole('button', { name: 'Export', exact: true });
  await expect(saveButton).toHaveCSS('position', 'fixed').catch(() => undefined);
  const actionsRegion = page.getByRole('region', { name: 'Save and export' });
  await expect(actionsRegion).toHaveCSS('position', 'fixed');
  const [saveBox, exportBox] = await Promise.all([saveButton.boundingBox(), exportButton.boundingBox()]);
  const viewport = page.viewportSize()!;
  expect(saveBox && exportBox && saveBox.x > viewport.width * 0.7 && exportBox.x > viewport.width * 0.7).toBe(true);
  await saveButton.click();
  await expect(page.getByText('Changes saved.')).toBeVisible();
  await page.getByRole('button', { name: 'Dismiss notification' }).click();
  await expect(page.getByText('Changes saved.')).toHaveCount(0);
  let dialog = await openExport(page);
  await dialog.getByRole('button', { name: 'Save exact PDF to archive' }).click();
  await expect(dialog.getByText('PDF archived.')).toBeVisible({ timeout: 30_000 });
  await close(dialog);
  await dashboard(page);
  await page.getByRole('button', { name: 'Backup & restore' }).click();
  dialog = page.getByRole('dialog', { name: 'Backup & restore' });
  const archive = await download(page, dialog.getByRole('button', { name: 'Download backup ZIP' }));
  const files = unzipSync(archive);
  expect(files['invoice-ledger.json']).toBeDefined();
  const key = Object.keys(files).find(path => path.startsWith('files/exports/' + invoiceId + '/'));
  expect(key).toBeDefined();
  expect(Buffer.from(files[key!]).subarray(0, 5).toString()).toBe('%PDF-');
  const current = await (await page.request.get('/api/invoices/' + invoiceId)).json();
  const changed = await page.request.put('/api/invoices/' + invoiceId, { data: {
    version: current.version, draft: { name: 'Newer billing name', archived: false, snapshot: current.snapshot },
  } });
  expect(changed.ok()).toBe(true);
  await dialog.getByLabel('Backup ZIP').setInputFiles({ name: 'invoice-ledger.zip', mimeType: 'application/zip', buffer: archive });
  await expect(dialog.getByLabel('Restore mode')).toBeVisible({ timeout: 25_000 });
  await dialog.getByLabel('Apply to this workspace').check();
  await dialog.getByRole('button', { name: 'Restore backup' }).click();
  await expect(dialog.getByText(/Restore complete/)).toBeVisible({ timeout: 30_000 });
  expect((await (await page.request.get('/api/invoices/' + invoiceId)).json()).name).toBe('Newer billing name');
  await dialog.getByLabel('Restore mode').selectOption('replace');
  await dialog.getByLabel('Apply to this workspace').check();
  await dialog.getByRole('button', { name: 'Restore backup' }).click();
  await expect(dialog.getByText(/Restore complete/)).toBeVisible({ timeout: 30_000 });
  expect((await (await page.request.get('/api/invoices/' + invoiceId)).json()).name).toBe('Backup source');
});

test('mobile workspace passes axe checks and supports keyboard dialog and pane navigation', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await dashboard(page);
  const primary = page.getByRole('button', { name: 'New invoice / bill' });
  await primary.focus();
  await page.keyboard.press('Enter');
  const dialog = page.getByRole('dialog', { name: 'New invoice / bill' });
  await expect(dialog).toBeVisible();
  for (let i = 0; i < 7; i++) {
    await page.keyboard.press('Tab');
    expect(await dialog.evaluate(element => element.contains(document.activeElement))).toBe(true);
  }
  const audit = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  expect(audit.violations.map(item => ({ id: item.id, nodes: item.nodes.map(entry => entry.target) }))).toEqual([]);
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(primary).toBeFocused();
  await create(page, 'Mobile document');
  const editor = page.getByRole('tab', { name: 'Editor', exact: true });
  await editor.focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('tab', { name: 'Preview', exact: true })).toHaveAttribute('aria-selected', 'true');
  await expect(viewer(page)).toBeVisible();
  await page.getByRole('tab', { name: 'Editor', exact: true }).click();
  const auditEditor = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  expect(auditEditor.violations.map(item => ({ id: item.id, nodes: item.nodes.map(entry => entry.target) }))).toEqual([]);
  await dashboard(page);
  await page.getByRole('searchbox', { name: 'Search documents' }).fill('Mobile document');
  await page.getByRole('button', { name: 'Archive Mobile document', exact: true }).click();
  await expect(page.getByRole('link', { name: 'Mobile document', exact: true })).toHaveCount(0);
  await page.getByRole('tab', { name: 'Archived', exact: true }).click();
  await expect(page.getByRole('link', { name: 'Mobile document', exact: true })).toBeVisible();
});

test('issue and due dates survive saving, reloading, and clearing', async ({ page }) => {
  await create(page, 'Calendar regression');
  await page.getByLabel('Issue date', { exact: true }).fill('2026-12-11');
  await page.getByLabel('Due date', { exact: true }).fill('2026-12-12');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: /^Saved$/ })).toBeVisible();
  await page.reload();
  await expect(page.getByLabel('Issue date', { exact: true })).toHaveValue('2026-12-11');
  await expect(page.getByLabel('Due date', { exact: true })).toHaveValue('2026-12-12');
  await page.getByLabel('Due date', { exact: true }).fill('2026-12-10');
  await expect(page.getByRole('alert').filter({ hasText: 'Due date must be on or after the issue date.' })).toBeVisible();
  await page.getByLabel('Due date', { exact: true }).fill('');
  await page.getByLabel('Issue date', { exact: true }).fill('');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: /^Saved$/ })).toBeVisible();
  await page.reload();
  await expect(page.getByLabel('Issue date', { exact: true })).toHaveValue('');
  await expect(page.getByLabel('Due date', { exact: true })).toHaveValue('');
});

test('redesigned workspace navigation, themes and responsive dashboard remain accessible', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await dashboard(page);
  for (const [status, name, organization, total] of [
    ['draft', 'Office expenses - November', 'Example Manufacturing', '4200.00'],
    ['issued', 'Professional services', 'Example Trading Company', '12500.00'],
    ['paid', 'Travel and accommodation', 'Example Services', '8000.00'],
  ] as const) {
    const sample = newDraft();
    sample.name = name;
    sample.snapshot.recipient.organization = organization;
    sample.snapshot.recipient.clientName = 'Accounts team';
    sample.snapshot.metadata.status = status;
    sample.snapshot.metadata.issueDate = '2026-11-27';
    sample.snapshot.metadata.invoiceNumber = 'EX-' + status.toUpperCase();
    sample.snapshot.metadata.number = sample.snapshot.metadata.invoiceNumber;
    sample.snapshot.total = total;
    const response = await page.request.post('/api/invoices', { data: { ...sample, id: 'ui-preview-' + status }, headers: { Origin: new URL(page.url()).origin } });
    expect(response.ok()).toBe(true);
  }
  await dashboard(page);
  await page.getByRole('button', { name: 'Refresh', exact: true }).click();
  await expect(page.getByRole('link', { name: 'Professional services', exact: true })).toBeVisible();
  await page.getByRole('link', { name: 'Create a document', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'New invoice / bill' })).toBeVisible();
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  const navigation = page.getByRole('navigation', { name: 'Document navigation' });
  await navigation.getByRole('link', { name: 'Drafts', exact: true }).click();
  await expect(page.getByRole('tab', { name: 'Draft', exact: true })).toHaveAttribute('aria-selected', 'true');
  await navigation.getByRole('link', { name: 'Archived', exact: true }).click();
  await expect(page.getByRole('tab', { name: 'Archived', exact: true })).toHaveAttribute('aria-selected', 'true');
  await navigation.getByRole('link', { name: 'All documents', exact: true }).click();
  await expect(page.getByRole('tab', { name: 'All', exact: true })).toHaveAttribute('aria-selected', 'true');
  await page.getByText('Company and date filters', { exact: true }).click();
  await expect(page.getByLabel('Company', { exact: true })).toBeVisible();
  await expect(page.getByLabel('Bill date from', { exact: true })).toBeVisible();
  await page.getByText('Company and date filters', { exact: true }).click();
  for (const theme of ['light', 'dark']) {
    await page.getByLabel('Theme', { exact: true }).selectOption(theme);
    await expect(page.locator('.workspace')).toHaveAttribute('data-theme', theme);
    const audit = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
    expect(audit.violations.map(item => ({ id: item.id, nodes: item.nodes.map(entry => entry.target) }))).toEqual([]);
    await page.screenshot({ path: resolve(__dirname, '..', '..', '.invoice-ledger-artifacts', 'ui-dashboard-' + theme + '.png'), fullPage: true });
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.locator('.app-sidebar')).toBeHidden();
  expect(await page.locator('body').evaluate(element => element.scrollWidth <= window.innerWidth)).toBe(true);
  await expect(page.getByRole('button', { name: 'New invoice / bill', exact: true })).toBeVisible();
  await page.screenshot({ path: resolve(__dirname, '..', '..', '.invoice-ledger-artifacts', 'ui-dashboard-mobile.png'), fullPage: true });
});
