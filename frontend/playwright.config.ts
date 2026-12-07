import { defineConfig, devices } from '@playwright/test';

const frontendPort = '3000';
const backendPort = process.env.INVOICE_LEDGER_E2E_BACKEND_PORT || '8000';
const frontendUrl = 'http://localhost:' + frontendPort;
if (![frontendPort, backendPort].every(port => /^\d+$/.test(port) && +port > 0 && +port < 65536)) {
  throw new Error('Test ports must be numeric TCP ports.');
}

export default defineConfig({
  testDir: 'tests', timeout: 180_000, workers: 1, fullyParallel: false,
  use: {
    ...devices['Desktop Chrome'],
    baseURL: frontendUrl, actionTimeout: 25_000,
    channel: process.platform === 'win32' && !process.env.INVOICE_LEDGER_CHROME ? 'chrome' : undefined,
    launchOptions: { executablePath: process.env.INVOICE_LEDGER_CHROME || undefined },
  },
  webServer: [
    {
      command: process.platform === 'win32'
        ? 'powershell -NoProfile -ExecutionPolicy Bypass -File ../scripts/invoice-ledger-local-backend.ps1 -Port ' + backendPort
        : 'cd ../backend && .venv/bin/python local_server.py --port ' + backendPort,
      url: 'http://localhost:' + backendPort + '/api/session', reuseExistingServer: false, timeout: 90_000,
    },
    {
      command: 'npm run start:local', url: frontendUrl,
      env: { BROWSER: 'none', HOST: 'localhost', PORT: frontendPort, INVOICE_LEDGER_E2E_BACKEND_PORT: backendPort, REACT_APP_INVOICE_LEDGER_DEVELOPMENT: 'true' }, reuseExistingServer: false, timeout: 180_000,
    },
  ],
});
