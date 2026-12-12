import { joinApiUrl, endpoint } from '../../services/apiClient';
test.each(['https://example.test/prod','https://example.test/prod/','https://example.test/prod///'])('joins session path at %s', base => {
  expect(joinApiUrl(base,'/api/session')).toBe('https://example.test/prod/api/session');
});
test('substitutes encoded identifiers and preserves pagination', () => {
  process.env.REACT_APP_INVOICES_GET = '/api/invoices/{invoice_id}';
  expect(endpoint('https://example.test/prod/', 'GET', '/api/invoices/id%20one?cursor=next%2Fpage'))
    .toBe('https://example.test/prod/api/invoices/id%20one?cursor=next%2Fpage');
});
test('rejects an endpoint pointing outside the API', () => {
  const previous = process.env.REACT_APP_SESSION_GET;
  process.env.REACT_APP_SESSION_GET = 'https://other.example/session';
  try { expect(() => endpoint('https://example.test/prod','GET','/api/session')).toThrow('Invalid API endpoint'); }
  finally { process.env.REACT_APP_SESSION_GET = previous; }
});
