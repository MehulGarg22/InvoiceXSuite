const paths = require('react-scripts/config/paths');
const proxySignedStorage = require('./signed-storage-proxy.cjs');

module.exports = function devServer(proxy) {
  if (process.env.HOST !== 'localhost') throw new Error('Use HOST=localhost for the local InvoiceLedger workspace.');
  const testPort = process.env.INVOICE_LEDGER_E2E_BACKEND_PORT;
  if (testPort && (!/^\d+$/.test(testPort) || +testPort < 1 || +testPort > 65535)) throw new Error('Invalid local API port.');
  const hosted = process.env.REACT_APP_INVOICE_LEDGER_HOSTED_DEV === 'true';
  const api = hosted ? new URL(process.env.REACT_APP_BASE_URL) : null;
  if (api && !/^https:\/\/[a-z0-9]+\.execute-api\.us-east-1\.amazonaws\.com\/prod\/?$/.test(api.href)) {
    throw new Error('The hosted development proxy requires the regional InvoiceLedger prod API.');
  }
  const target = api?.origin ?? (testPort ? 'http://127.0.0.1:' + testPort : proxy[0].target);
  const route = { context: ['/api'], target, changeOrigin: true };
  if (api) route.pathRewrite = { '^/api': api.pathname.replace(/\/+$/, '') + '/api' };
  const caseUrl = hosted ? process.env.REACT_APP_MSME_PETITIONS_BASE_URL?.trim() : undefined;
  let caseRoute;
  if (caseUrl) {
    if (!/^https:\/\/[a-z0-9]+\.execute-api\.us-east-1\.amazonaws\.com\/prod\/?$/.test(caseUrl)) {
      throw new Error('The case development proxy requires the regional MSME prod API.');
    }
    const cases = new URL(caseUrl);
    caseRoute = { context: ['/api/msmepetitions'], target: cases.origin, changeOrigin: true,
      pathRewrite: { '^/api': cases.pathname.replace(/\/+$/, '') + '/api' },
      // The local-origin middleware validates browser requests first. This is a server-to-server hop.
      onProxyReq(proxyReq) { proxyReq.removeHeader('origin'); },
    };
  }
  return {
    allowedHosts: ['localhost'],
    static: { directory: paths.appPublic, publicPath: '/' },
    historyApiFallback: true,
    client: { overlay: { errors: true, warnings: false } },
    proxy: caseRoute ? [caseRoute, route] : [route],
    setupMiddlewares(middlewares) {
      middlewares.unshift({ name: 'invoice-ledger-local-origin', middleware(req, res, next) {
        const origin = req.headers.origin;
        if (!/^localhost(:\d+)?$/i.test(req.headers.host || '') ||
            req.headers['sec-fetch-site'] === 'cross-site' || (origin && origin !== 'http://' + req.headers.host)) {
          res.sendStatus(403);
          return;
        }
        next();
      } });
      if (hosted) middlewares.splice(1, 0, { name: 'invoice-ledger-signed-storage', middleware: proxySignedStorage });
      return middlewares;
    },
  };
};
