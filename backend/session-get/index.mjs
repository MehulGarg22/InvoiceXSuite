// Only REST Gateway's Cognito authorizer or trusted IAM invokers may supply claims.
export async function handler(event) {
  const origin = Object.entries(event.headers ?? {}).find(([k]) => k.toLowerCase() === 'origin')?.[1];
  const allowed = (process.env.INVOICE_LEDGER_ORIGIN ?? '').split(',').map(s => s.trim());
  const headers = {
    'Cache-Control': 'no-store', 'Content-Type': 'application/json', Vary: 'Origin',
    'X-Content-Type-Options': 'nosniff',
    'Access-Control-Allow-Methods': 'GET,OPTIONS',
    'Access-Control-Allow-Headers': 'Authorization,Content-Type',
  };
  const reply = (statusCode, data) => ({ statusCode, headers, body: JSON.stringify(data) ?? '' });
  if (origin) {
    if (origin === '*' || !allowed.includes(origin)) return reply(403, { detail: 'Origin is not allowed.' });
    headers['Access-Control-Allow-Origin'] = origin;
  }
  if (event.httpMethod === 'OPTIONS') return origin ? reply(204) : reply(403);
  if (event.httpMethod !== 'GET') return reply(405);
  const { sub, aud, exp, token_use } = event.requestContext?.authorizer?.claims ?? {};
  const expires = typeof exp === 'string' && /^\w{3} \w{3} \d{2} \d{2}:\d{2}:\d{2} UTC \d{4}$/.test(exp)
    ? Date.parse(exp) : Number(exp) * 1000;
  if (!aud || aud !== process.env.INVOICE_LEDGER_CLIENT_ID || token_use !== 'id' ||
      typeof sub !== 'string' || !/^[a-zA-Z0-9_-]{1,128}$/.test(sub) ||
      !['string','number'].includes(typeof exp) || !Number.isFinite(expires) || expires <= Date.now()) {
    return reply(401, { detail: 'Sign in to open InvoiceLedger.' });
  }
  return reply(200, { owner: sub });
}
