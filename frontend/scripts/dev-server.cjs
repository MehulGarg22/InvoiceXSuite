const paths = require('react-scripts/config/paths');

module.exports = function devServer(proxy) {
  if (process.env.HOST !== 'localhost') throw new Error('Use HOST=localhost for the local InvoiceLedger workspace.');
  const testPort = process.env.INVOICE_LEDGER_E2E_BACKEND_PORT;
  if (testPort && (!/^\d+$/.test(testPort) || +testPort < 1 || +testPort > 65535)) throw new Error('Invalid local API port.');
  const target = testPort ? 'http://127.0.0.1:' + testPort : proxy[0].target;
  return {
    allowedHosts: ['localhost'],
    static: { directory: paths.appPublic, publicPath: '/' },
    historyApiFallback: true,
    client: { overlay: { errors: true, warnings: false } },
    proxy: [{ context: ['/api'], target, changeOrigin: true }],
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
      return middlewares;
    },
  };
};
