import { expect, test } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { createHash } from 'node:crypto';
import { createSnapshot, newDraft, templates } from '../src/components/resumes/templates';
import { id, newEntry, newParagraph, newSpan } from '../src/models/resume';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { readFile } from 'node:fs/promises';

test('creates and reopens a resume, previews and saves its exact downloaded PDF', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'New resume' }).click();
  await page.getByRole('textbox', { name: 'Resume name' }).fill('Assurance resume');
  await page.getByRole('button', { name: 'Create resume', exact: true }).click();
  await page.getByLabel('Full name', { exact: true }).fill('Élodie Résumé');
  await page.getByLabel('Email', { exact: true }).fill('test@example.com');
  await page.getByRole('button', { name: 'Save draft', exact: true }).click();
  await expect(page.getByRole('status', { name: '' }).filter({ hasText: /^Saved$/ })).toBeVisible();
  await expect(page.locator('.pdf-page canvas')).toBeVisible();
  await page.getByRole('button', { name: 'Download', exact: true }).click();
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download PDF', exact: true }).click();
  const saved = await download;
  expect(saved.suggestedFilename()).toBe('Assurance resume.pdf');
  const data = await readFile((await saved.path())!);
  await saved.saveAs('test-results/ddg-ui-test.pdf');
  await expect(page.getByText('PDF downloaded. A verified copy is saved in PDF history.')).toBeVisible();
  const resumeId = page.url().split('/').at(-1);
  const cloud = await page.request.get('/api/resumes/' + resumeId + '/exports').then(response => response.json());
  const latest = cloud.items[0];
  expect(latest.checksum).toBe(createHash('sha256').update(data).digest('hex'));
  const remote = await page.request.get('/api/resumes/' + resumeId + '/exports/' + latest.id + '/download').then(response => response.json());
  const exact = await page.request.get(remote.url).then(response => response.body());
  expect(exact.equals(data)).toBe(true);
  const reviewed = await page.request.post('/api/import/file', {
    multipart: { document: { name: 'assurance.pdf', mimeType: 'application/pdf', buffer: data } },
  });
  expect(reviewed.ok(), await reviewed.text()).toBe(true);
  expect((await reviewed.json()).personal.email).toBe('test@example.com');
  await page.getByRole('button', { name: 'Close', exact: true }).click();
  await page.screenshot({ path: 'test-results/ddg-editor.png' });
  await page.getByLabel('Full name', { exact: true }).fill('New display name');
  await page.getByRole('button', { name: 'Save draft', exact: true }).click();
  await page.reload();
  await expect(page.getByLabel('Full name', { exact: true })).toHaveValue('New display name');
  expect((await page.request.get(remote.url).then(response => response.body())).equals(data)).toBe(true);

  await page.goto('/');
  await page.getByRole('button', { name: 'Import resume', exact: true }).click();
  await page.getByLabel('Resume file').setInputFiles({ name: 'original.pdf', mimeType: 'application/pdf', buffer: data });
  await page.getByRole('button', { name: 'Apply selected content' }).click();
  await expect(page.getByLabel('Email', { exact: true })).toHaveValue('test@example.com');
  await page.goto('/');
  await page.getByRole('button', { name: 'View history for Imported resume', exact: true }).click();
  await page.getByRole('button', { name: 'Original files', exact: true }).click();
  await expect(page.getByText('original.pdf', { exact: true })).toBeVisible();
  const sourceDownload = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download original', exact: true }).click();
  expect((await readFile((await (await sourceDownload).path())!)).equals(data)).toBe(true);
});

test('all templates render searchable fonts and links including multipage columns', async ({ page }) => {
  await page.goto('/');
  const result = [];
  for (const template of templates) {
    const snapshot = createSnapshot(template.id);
    if (template.id === 'minimalist') snapshot.design.size = 'LETTER';
    snapshot.content.personal = { name: 'Élodie Pérez', headline: 'Résumé', email: 'test@example.com', portfolio: 'https://example.com/' };
    const exp = snapshot.content.sections.find(section => section.kind === 'experience')!;
    const skills = snapshot.content.sections.find(section => section.kind === 'skills')!;
    if (template.id === 'software') exp.breakBefore = true;
    exp.entries = Array.from({ length: template.id === 'two-column' ? 30 : 2 }, (_, index) => {
      const entry = newEntry();
      entry.fields = { title: 'Experience marker ' + index, organization: 'Example Org', start: '2020-01', end: '2023-05' };
      entry.paragraphs = [newParagraph('bullet', 'Verified text café naïve résumé ' + 'longword'.repeat(20))];
      return entry;
    });
    skills.entries[0].fields = { title: 'Languages', items: 'SQL\nScala\nSidebar marker' };
    if (template.id === 'two-column') {
      for (let index = 1; index <= 32; index++) {
        const entry = newEntry();
        entry.fields = { title: 'Skill group ' + index, items: 'Sidebar line ' + index + '\nData analysis\nTarget marker ' + index };
        skills.entries.push(entry);
      }
      skills.mode = 'list';
    }
    snapshot.content.sections[0].entries[0].paragraphs = [
      { ...newParagraph(), spans: [{ ...newSpan('Portfolio link'), href: 'https://example.com/path', bold: true, italic: true }] },
    ];
    const resumeId = id();
    const created = await page.request.post('/api/resumes', { data: { ...newDraft(template.id), id: resumeId, snapshot } });
    expect(created.ok(), await created.text()).toBe(true);
    await page.goto('/#/resume/' + resumeId);
    await page.getByRole('button', { name: 'Download', exact: true }).click();
    await page.getByLabel('Save exact PDF to history').uncheck();
    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Download PDF', exact: true }).click();
    const data = await readFile((await (await download).path())!);
    const pdf = await getDocument({ data: Uint8Array.from(data), isEvalSupported: false }).promise;
    const pages = [];
    const urls: string[] = [];
    const sizes: [number, number][] = [];
    const clippedText: string[] = [];
    for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber++) {
      const pdfPage = await pdf.getPage(pageNumber);
      const viewport = pdfPage.getViewport({ scale: 1 });
      sizes.push([viewport.width, viewport.height]);
      const data = await pdfPage.getTextContent();
      for (const item of data.items) {
        if ('str' in item && item.str.trim() && (item.transform[4] < -1 || item.transform[4] + item.width > viewport.width + 1 ||
          item.transform[5] < 0 || item.transform[5] > viewport.height + 1)) clippedText.push(item.str);
      }
      pages.push(data.items.flatMap(item => 'str' in item ? [item.str] : []).join(' '));
      urls.push(...(await pdfPage.getAnnotations()).flatMap(item => item.url ? [item.url] : []));
    }
    const blanks = pages.flatMap((text, i) => !text.replace(/\b\d+\s*\/\s*\d+\b/g, '').trim() ? [i + 1] : []);
    result.push({ id: template.id, pages, urls, sizes, clippedText, blanks });
    await pdf.destroy();
  }
  for (const one of result) {
    const text = one.pages.join(' ');
    expect(one.blanks).toEqual([]);
    expect(one.clippedText).toEqual([]);
    const [width, height] = one.sizes[0];
    expect(width).toBeCloseTo(one.id === 'minimalist' ? 612 : 595.28, 1);
    expect(height, one.id).toBeCloseTo(one.id === 'minimalist' ? 792 : 841.89, 1);
    expect(text).toContain('Élodie Pérez');
    expect(text).toContain('Résumé');
    expect(text).toContain('Experience marker 1');
    expect(text).toContain('Sidebar marker');
    expect(one.urls).toContain('https://example.com/path');
  }
  expect(result[0].pages.join(' ').indexOf('Experience marker 0')).toBeLessThan(result[0].pages.join(' ').indexOf('Sidebar marker'));
  const manual = result.find(item => item.id === 'software')!;
  expect(manual.pages[1]).toContain('Experience marker 0');
  const two = result.find(item => item.id === 'two-column')!;
  expect(two.pages.length).toBeGreaterThan(1);
  expect(two.pages.join(' ')).toContain('Experience marker 29');
  expect(two.pages.join(' ')).toContain('Target marker 32');
});

test('creates a blank Compact Professional resume with the reference layout defaults', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'New resume' }).click();
  const dialog = page.getByRole('dialog', { name: 'Create a resume' });
  await dialog.getByRole('combobox').selectOption('compact-professional');
  await dialog.getByLabel('Resume name', { exact: true }).fill('Compact layout check');
  await dialog.getByRole('button', { name: 'Create resume', exact: true }).click();
  await expect(page.getByLabel('Full name', { exact: true })).toHaveValue('');
  const resumeId = page.url().split('/').at(-1);
  const response = await page.request.get('/api/resumes/' + resumeId);
  expect(response.ok()).toBe(true);
  const { snapshot } = await response.json();
  expect(snapshot.template).toBe('compact-professional');
  expect(snapshot.design.header).toMatchObject({ align: 'center', contact: 'grouped' });
  expect(snapshot.content.personal).toEqual({});
  expect(snapshot.content.links).toEqual([]);
  expect(snapshot.content.sections.map((section: { title: string }) => section.title)).toEqual([
    'Professional Summary', 'Skills', 'Work Experience', 'Personal Project', 'Education', 'Certifications',
  ]);
  await page.getByLabel('Full name', { exact: true }).fill('Example Candidate');
  await page.getByLabel('Email', { exact: true }).fill('candidate@example.test');
  await expect(page.locator('.pdf-page canvas')).toBeVisible();
});

test('mobile editor exposes both tabs without horizontal overflow', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 780 });
  await page.goto('/');
  await page.getByRole('button', { name: 'New resume' }).click();
  await page.getByRole('textbox', { name: 'Resume name' }).fill('Mobile resume');
  await page.getByRole('button', { name: 'Create resume', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Editor', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Preview', exact: true }).click();
  await expect(page.getByRole('combobox', { name: 'Preview zoom' })).toBeVisible();
  await expect(page.locator('.pdf-page canvas')).toBeVisible();
  await page.screenshot({ path: 'test-results/ddg-mobile.png' });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
});

test('preserves a variant across offline edits and rejects a stale save', async ({ page, context }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'New resume' }).click();
  await page.getByRole('textbox', { name: 'Resume name' }).fill('Career master');
  await page.getByRole('button', { name: 'Create resume', exact: true }).click();
  await page.getByLabel('Full name', { exact: true }).fill('Original name');
  const masterId = page.url().split('/').at(-1);
  await page.getByRole('button', { name: 'Save draft', exact: true }).click();
  await expect(page.locator('.save-status')).toHaveText('Saved');
  await page.getByText('Variant and filing details', { exact: true }).click();
  await page.getByRole('button', { name: 'Create variant', exact: true }).click();
  await page.getByLabel('Variant name').fill('Job variant');
  await page.getByRole('dialog', { name: 'Create independent variant' }).getByRole('button', { name: 'Create variant', exact: true }).click();
  await expect(page.getByLabel('Resume name', { exact: true })).toHaveValue('Job variant');
  const variantId = page.url().split('/').at(-1);
  expect(variantId).not.toBe(masterId);

  await context.setOffline(true);
  await page.getByLabel('Full name', { exact: true }).fill('Variant name');
  await expect(page.locator('.save-status')).toHaveText('Offline');
  expect(await page.evaluate(id => Object.keys(localStorage).some(key => key.endsWith(':' + id)), variantId)).toBe(true);
  await context.setOffline(false);
  await expect(page.locator('.save-status')).toHaveText('Saved');
  const master = await page.request.get('/api/resumes/' + masterId).then(response => response.json());
  expect(master.snapshot.content.personal.name).toBe('Original name');

  const variant = await page.request.get('/api/resumes/' + variantId).then(response => response.json());
  const { id: _id, updatedAt: _updated, createdAt: _created, version, ...draft } = variant;
  const anotherEditor = await page.request.put('/api/resumes/' + variantId, { data: { version, draft: { ...draft, notes: 'Another editor' } } });
  expect(anotherEditor.ok()).toBe(true);
  await page.getByLabel('Full name', { exact: true }).fill('Attempted stale name');
  await expect(page.locator('.save-status')).toHaveText('Conflict');
  page.once('dialog', dialog => dialog.accept());
  await page.getByRole('button', { name: 'Use cloud draft', exact: true }).click();
  await expect(page.getByLabel('Full name', { exact: true })).toHaveValue('Variant name');
});

test('checks dashboard and editor accessibility and keyboard dialog navigation', async ({ page }) => {
  const scan = async () => {
    const result = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
      .analyze();
    expect(result.violations.map(violation => ({ rule: violation.id, elements: violation.nodes.map(node => node.target) }))).toEqual([]);
  };
  await page.goto('/');
  const newResume = page.getByRole('button', { name: 'New resume', exact: true });
  await expect(newResume).toBeVisible();
  await scan();
  await newResume.focus();
  await page.keyboard.press('Enter');
  const modal = page.getByRole('dialog', { name: 'Create a resume' });
  await expect(modal).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(modal).toHaveCount(0);
  await expect(newResume).toBeFocused();
  await page.keyboard.press('Enter');
  await modal.getByRole('textbox', { name: 'Resume name' }).fill('Accessible resume');
  await modal.getByRole('button', { name: 'Create resume', exact: true }).click();
  await expect(page.getByLabel('Full name', { exact: true })).toBeVisible();
  await scan();
});

test('retains a photo and named revision across ZIP merge and replace', async ({ page }) => {
  const resumeId = id();
  const path = '/api/resumes/' + resumeId;
  const created = await page.request.post('/api/resumes', { data: { ...newDraft(), id: resumeId, name: 'Backup test' } });
  expect(created.ok()).toBe(true);
  await page.goto('/#/resume/' + resumeId);
  const photo = await page.screenshot({ clip: { x: 0, y: 0, width: 2, height: 2 } });
  await page.getByLabel('Upload resume photo').setInputFiles({ name: 'test.png', mimeType: 'image/png', buffer: photo });
  await expect(page.getByText('Photo saved. Choose its position under Design.')).toBeVisible();
  await page.getByRole('button', { name: 'Save draft', exact: true }).click();
  await expect(page.locator('.save-status')).toHaveText('Saved');
  await page.getByRole('button', { name: 'Save named revision' }).click();
  await page.getByLabel('Revision name').fill('Photo revision');
  await page.getByRole('button', { name: 'Save revision', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  const revisions = () => page.request.get(path + '/revisions').then(response => response.json());
  const saved = (await revisions()).items;
  expect(saved).toHaveLength(1);
  const asset = '/api/assets/' + saved[0].snapshot.content.photoId + '/download';
  await page.goto('/#/dashboard');
  await page.getByRole('button', { name: 'Backup and restore' }).click();
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download data backup' }).click();
  const backup = await readFile((await (await download).path())!);
  const current = await page.request.get(path).then(response => response.json());
  const { id: _id, version, createdAt: _created, updatedAt: _updated, ...draft } = current;
  expect((await page.request.put(path, { data: { version, draft: { ...draft, name: 'After backup' } } })).ok()).toBe(true);
  for (const mode of ['merge', 'replace']) {
    await page.getByLabel('Choose a DDG backup ZIP').setInputFiles({ name: 'backup.zip', mimeType: 'application/zip', buffer: backup });
    await page.getByLabel('When a record already exists').selectOption(mode);
    page.once('dialog', confirmation => confirmation.accept());
    await page.getByRole('button', { name: 'Restore backup' }).click();
    await expect(page.getByText(/records restored\./)).toBeVisible();
    expect((await page.request.get(path).then(response => response.json())).name).toBe(mode === 'merge' ? 'After backup' : 'Backup test');
  }
  expect((await revisions()).items).toEqual(saved);
  const { url } = await page.request.get(asset).then(response => response.json());
  expect(await page.request.get(url).then(response => response.body())).toEqual(photo);
});
