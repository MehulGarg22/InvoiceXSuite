import { readFileSync } from 'fs';
import { resolve } from 'path';
import { runInNewContext } from 'vm';
const invoice = 'https://syntheticinvoice.execute-api.us-east-1.amazonaws.com/prod';
const cases = 'https://syntheticcases.execute-api.us-east-1.amazonaws.com/prod';
function proxyConfig(hosted = true) {
  const module = { exports: undefined as any };
  runInNewContext(readFileSync(resolve('scripts/dev-server.cjs'), 'utf8'), {
    module, URL, process: { env: { HOST: 'localhost', REACT_APP_INVOICE_LEDGER_HOSTED_DEV: String(hosted), REACT_APP_BASE_URL: invoice, REACT_APP_MSME_PETITIONS_BASE_URL: cases } },
    require: (name: string) => name === 'react-scripts/config/paths' ? { appPublic: '/synthetic/public' } : () => {},
  });
  return module.exports([{ target: 'http://127.0.0.1:8000' }]);
}
test('hosted localhost routes cases first, preserves invoice routing and removes only the forwarded Origin', () => {
  const config = proxyConfig(), [caseRoute, invoiceRoute] = config.proxy;
  expect(caseRoute.context).toEqual(['/api/msmepetitions']);
  expect(caseRoute.target).toBe(new URL(cases).origin);
  expect(caseRoute.pathRewrite['^/api']).toBe('/prod/api');
  expect(invoiceRoute.context).toEqual(['/api']); expect(invoiceRoute.target).toBe(new URL(invoice).origin);
  const removeHeader = jest.fn(); caseRoute.onProxyReq({ removeHeader });
  expect(removeHeader).toHaveBeenCalledTimes(1); expect(removeHeader).toHaveBeenCalledWith('origin');
  const middlewares = config.setupMiddlewares([]), next = jest.fn(), sendStatus = jest.fn();
  middlewares[0].middleware({ headers: { host: 'localhost:3000', origin: 'http://localhost:3000' } }, { sendStatus }, next);
  expect(next).toHaveBeenCalledTimes(1);
  middlewares[0].middleware({ headers: { host: 'localhost:3000', origin: 'https://other.example.test' } }, { sendStatus }, next);
  expect(sendStatus).toHaveBeenCalledWith(403); expect(next).toHaveBeenCalledTimes(1);
});
test('explicit local development keeps the existing loopback route only', () => {
  const config = proxyConfig(false);
  expect(config.proxy).toHaveLength(1); expect(config.proxy[0].target).toBe('http://127.0.0.1:8000');
});
test('hosted startup loads the optional case URL before CRA starts, without reading real private settings', () => {
  const env: Record<string, string> = {}, start = jest.fn();
  const settings = { REACT_APP_USER_POOL_ID: 'us-east-1_Synthetic', REACT_APP_CLIENT_ID: 'syntheticclient', REACT_APP_BASE_URL: invoice, REACT_APP_MSME_PETITIONS_BASE_URL: cases };
  runInNewContext(readFileSync(resolve('scripts/start-hosted.cjs'), 'utf8'), {
    __dirname: resolve('scripts'), process: { env, exit: () => { throw new Error('Unexpected startup exit'); } }, console: { log: () => {}, error: () => {} },
    require: (name: string) => {
      if (name === 'node:fs') return { readFileSync: () => '' };
      if (name === 'node:path') return { resolve };
      if (name === 'node:util') return { parseEnv: () => settings };
      if (name === 'react-scripts/scripts/start') { start(); return {}; }
      throw new Error('Unexpected dependency');
    },
  });
  expect(env.REACT_APP_MSME_PETITIONS_BASE_URL).toBe(cases); expect(env.REACT_APP_BASE_URL).toBe(invoice);
  expect(env.REACT_APP_INVOICE_LEDGER_HOSTED_DEV).toBe('true'); expect(start).toHaveBeenCalledTimes(1);
});
