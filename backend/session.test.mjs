import test from 'node:test';
import assert from 'node:assert/strict';
import { handler } from './session-get/index.mjs';
import { readFileSync } from 'node:fs';

const origins = ['http://localhost:3000','https://nyaydesk.netlify.app','https://example.cloudfront.net'];
process.env.INVOICE_LEDGER_ORIGIN = origins.join(',');
process.env.INVOICE_LEDGER_CLIENT_ID = 'test';
for (const Origin of origins) test(Origin, async () => {
  const event = { headers: { Origin }, httpMethod: 'OPTIONS' };
  const pre = await handler(event);
  assert.equal(pre.statusCode, 204);
  assert.equal(pre.body, '');
  assert.equal(pre.headers['Access-Control-Allow-Origin'], Origin);
  event.httpMethod = 'GET';
  const claims = { aud: 'test', token_use: 'id', exp: Date.now()/1000+60, sub: 'test-user' };
  event.requestContext = { authorizer: { claims } };
  const ok = await handler(event);
  assert.equal(ok.statusCode, 200);
  assert.equal(ok.headers['Access-Control-Allow-Origin'], Origin);
  assert.deepEqual(JSON.parse(ok.body), {owner: 'test-user'});
  for (const invalid of [{aud:'wrong'}, {exp:1}, {token_use:'access'}, {sub:'../'}]) {
    event.requestContext.authorizer.claims = {...claims, ...invalid};
    assert.equal((await handler(event)).statusCode, 401);
  }
});
test('gateway errors', () => {
  for (const name of ['template','msmepetitions-template']) {
    const text = readFileSync(new URL('../infrastructure/'+name+'.yaml', import.meta.url),'utf8');
    for (const key of ['DEFAULT_4XX','DEFAULT_5XX','UNAUTHORIZED','ACCESS_DENIED','EXPIRED_TOKEN','MISSING_AUTHENTICATION_TOKEN']) {
      const block = text.split(key+':')[1].split(/\r?\n {8}\S/)[0];
      for (const header of ['Origin','Methods','Headers']) assert.ok(block.includes('Access-Control-Allow-'+header));
    }
    assert.ok(!text.includes('AuthorizationScopes'));
  }
});
