import { devices, expect, test } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { invoiceSchema, newDraft, settingsSchema } from '../src/models/invoice';

const viewports = [
  { name: 'desktop', options: { viewport: { width: 1440, height: 1000 } } },
  { name: 'android', options: { viewport: devices['Pixel 7'].viewport, isMobile: true, hasTouch: true, deviceScaleFactor: devices['Pixel 7'].deviceScaleFactor, userAgent: devices['Pixel 7'].userAgent } },
  { name: 'small-android', options: { viewport: { width: 320, height: 740 }, isMobile: true, hasTouch: true } },
];
for (const viewport of viewports) test.describe(viewport.name, () => {
test.use(viewport.options);
test('mobile and desktop dashboard, status, timer, editor and dialogs', async ({ page }, info) => {
  const draft = newDraft();
  draft.name = 'Example expense bill';
  draft.snapshot.issuer.businessName = 'Example Company';
  let invoice = invoiceSchema.parse({ ...draft, id: 'mobile-test', version: 1, createdAt: '2026-12-07T00:00:00Z', updatedAt: '2026-12-07T00:00:00Z' });
  let config = settingsSchema.parse({});
  await page.route('**/api/**', async route => {
    const request = route.request();
    const pathname = new URL(request.url()).pathname;
    let body: unknown;
    if (pathname === '/api/session') body = { owner: 'synthetic-test-owner' };
    else if (pathname === '/api/settings') {
      if (request.method() === 'PUT') config = { ...config, ...request.postDataJSON(), version: config.version + 1 };
      body = config;
    } else if (pathname === '/api/invoices') body = { items: [invoice], cursor: null };
    else if (pathname === '/api/invoices/mobile-test') {
      if (request.method() === 'PUT') {
        const payload = request.postDataJSON();
        expect(payload.version).toBe(invoice.version);
        invoice = { ...invoice, ...payload.draft, version: invoice.version + 1 };
      }
      body = invoice;
    } else body = { items: [], cursor: null };
    await route.fulfill({ json: body });
  });
  await page.goto('/#/dashboard');
  await expect(page.getByRole('heading', { name: 'Documents', exact: true })).toBeVisible();
  await expect(page.getByRole('listitem', { name: invoice.name })).toBeVisible();
  const noOverflow = async () => expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await noOverflow();
  await page.screenshot({ path: info.outputPath('dashboard.png'), fullPage: true });
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await page.getByLabel('Theme', { exact: true }).selectOption('dark');
  await expect(page.locator('.workspace')).toHaveAttribute('data-theme', 'dark');
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await page.getByLabel('Theme', { exact: true }).selectOption('system');
  await page.getByRole('button', { name: 'Change status for ' + invoice.name }).click();
  const dialog = page.getByRole('dialog', { name: 'Change document status' });
  await dialog.getByLabel('Document status').selectOption('paid');
  await noOverflow();
  await dialog.getByRole('button', { name: 'Save status' }).click();
  await expect(dialog).not.toBeVisible();
  await expect(page.getByRole('listitem', { name: invoice.name }).getByText('Paid', { exact: true })).toBeVisible();
  await expect(page.getByText('Document status updated.', { exact: true })).toBeVisible();
  await expect(page.getByText('Document status updated.', { exact: true })).not.toBeVisible({ timeout: 7500 });
  await page.getByRole('button', { name: 'New invoice / bill' }).click();
  await expect(page.getByRole('dialog', { name: 'New invoice / bill' })).toBeVisible();
  await noOverflow();
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  await page.getByRole('listitem', { name: invoice.name }).getByRole('link', { name: 'Open', exact: true }).click();
  await expect(page.getByRole('heading', { name: invoice.name, exact: true })).toBeVisible();
  await expect(page.getByLabel('Document number')).toBeVisible();
  await noOverflow();
  await page.screenshot({ path: info.outputPath('editor.png'), fullPage: true });
  if (page.viewportSize()!.width < 1100) {
    await page.getByRole('tab', { name: 'Preview', exact: true }).click();
    await expect(page.getByRole('region', { name: 'PDF preview' })).toBeVisible();
    await expect(page.getByRole('region', { name: 'PDF preview' }).getByText('PDF preview', { exact: true })).toBeVisible({ timeout: 30000 });
    await noOverflow();
    await page.screenshot({ path: info.outputPath('preview.png'), fullPage: true });
  }
});

test('entry pages and loading design stay within the viewport', async ({ page }, info) => {
  // Exercise the public entry shell without connecting to a real account.
  await page.route('**/api/session', route => route.fulfill({ status: 503, json: { detail: 'Synthetic local session unavailable.' } }));
  await page.goto('/#/');
  await expect(page.getByRole('heading', { name: 'Local API unavailable' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.screenshot({ path: info.outputPath('entry.png'), fullPage: true });
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
});

});
