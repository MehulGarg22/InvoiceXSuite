const https = require('node:https');

const prefix = '/__invoice-ledger/storage/';
const targetPattern = /^([a-z0-9-]+\.s3\.us-east-1\.amazonaws\.com)(\/users\/[^?#]+\?[^#]+)$/;
const requestHeaders = ['content-type', 'content-length', 'if-none-match', 'x-amz-checksum-sha256'];
const responseHeaders = ['content-type', 'content-length', 'content-disposition', 'etag'];

function proxySignedStorage(req, res, next) {
  if (!req.url.startsWith(prefix)) return next();
  const match = targetPattern.exec(req.url.slice(prefix.length));
  if (!match || !match[1].startsWith('invoice-ledger-') || !['GET', 'PUT'].includes(req.method)) {
    return res.sendStatus(400);
  }

  const [, hostname, path] = match;
  const query = new URLSearchParams(path.slice(path.indexOf('?') + 1));
  if (!/^[a-f0-9]{64}$/.test(query.get('X-Amz-Signature') ?? '') ||
      query.get('X-Amz-Algorithm') !== 'AWS4-HMAC-SHA256') {
    return res.sendStatus(400);
  }

  // Preserve the signed path, query, host and upload headers. Browser auth and cookies stay local.
  const headers = Object.fromEntries(requestHeaders.filter(key => req.headers[key])
    .map(key => [key, req.headers[key]]));
  const upstream = https.request({ hostname, path, method: req.method, headers, timeout: 30_000 }, reply => {
    res.statusCode = reply.statusCode;
    res.setHeader('Cache-Control', 'no-store');
    for (const key of responseHeaders) if (reply.headers[key]) res.setHeader(key, reply.headers[key]);
    reply.on('error', () => res.destroy());
    reply.pipe(res);
  });
  upstream.on('timeout', () => upstream.destroy());
  upstream.on('error', () => {
    if (res.headersSent) res.destroy();
    else if (!res.destroyed) res.sendStatus(502);
  });
  res.on('close', () => upstream.destroy());
  req.on('error', () => upstream.destroy());
  req.pipe(upstream);
}

module.exports = proxySignedStorage;
