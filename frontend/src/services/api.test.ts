import axios from 'axios';
import { snapshotSchema } from '../models/invoice';
import { getSession } from '../components/loginAuth/auth';
import { ApiError, api, assets, createAsset, invoices, errorText } from './api';

jest.mock('axios', () => ({ __esModule: true, default: { request: jest.fn(), put: jest.fn(), get: jest.fn() } }));
jest.mock('../components/loginAuth/auth', () => ({ getSession: jest.fn() }));
const request = axios.request as jest.Mock;
const put = axios.put as jest.Mock;
const get = axios.get as jest.Mock;
const session = getSession as jest.Mock;
const originalBase = process.env.REACT_APP_BASE_URL;
beforeAll(() => { process.env.REACT_APP_BASE_URL = 'https://example.execute-api.us-east-1.amazonaws.com/prod'; });
afterAll(() => { process.env.REACT_APP_BASE_URL = originalBase; });
beforeEach(() => {
  jest.clearAllMocks();
  session.mockResolvedValue({
    getIdToken: () => ({ getJwtToken: () => 'id-token' }),
    getAccessToken: () => ({ getJwtToken: () => 'wrong-token' }),
  });
});

test('sends the Cognito ID token and maps REST errors with field details', async () => {
  request.mockResolvedValueOnce({ status: 200, data: { owner: 'tenant-a' } });
  expect(await api('/session')).toEqual({ owner: 'tenant-a' });
  expect(request.mock.calls[0][0]).toMatchObject({
    url: 'https://example.execute-api.us-east-1.amazonaws.com/prod/api/session',
    headers: { Authorization: 'Bearer id-token' },
  });

  const fields = [{ path: ['body', 'name'], message: 'missing' }];
  request.mockResolvedValueOnce({ status: 422, data: { detail: 'Check name.', fields } });
  await expect(api('/invoices', 'POST', {})).rejects.toMatchObject({ status: 422, fields, message: 'Check name.' });
  request.mockResolvedValueOnce({ status: 409, data: {} });
  await expect(api('/invoices/test-invoice', 'PUT', {})).rejects.toBeInstanceOf(ApiError);
});

test('paginates even when an empty page has a cursor', async () => {
  request.mockResolvedValueOnce({ status: 200, data: { items: [], cursor: 'INVOICE#later' } })
    .mockResolvedValueOnce({ status: 200, data: { items: [], cursor: null } });
  expect(await invoices.list()).toEqual([]);
  expect(request.mock.calls[1][0].url).toContain('cursor=INVOICE%23later');
});

test.each(['logo', 'signature', 'stamp'] as const)('uploads %s assets using only the signed headers', async kind => {
  const file = new File(['content'], 'generic.png', { type: 'image/png' });
  Object.defineProperty(file, 'arrayBuffer', { value: async () => Buffer.from([1, 2, 3]) });
  const url = 'https://invoice-ledger-data-example.s3.us-east-1.amazonaws.com/users/example/asset.png';
  const headers = { 'Content-Type': 'image/png', 'If-None-Match': '*', 'x-amz-checksum-sha256': 'signed-checksum' };
  const value = { id: 'asset', name: 'generic.png', kind, size: file.size, mime: file.type, checksum: 'a'.repeat(64),
    createdAt: '2026-01-01T00:00:00Z', storageKey: 'assets/asset.png', status: 'pending' };
  request.mockResolvedValueOnce({ status: 201, data: { record: value, upload: { url, headers } } })
    .mockResolvedValueOnce({ status: 200, data: { ...value, status: 'complete' } });
  expect((await createAsset(file, kind)).kind).toBe(kind);
  expect(request.mock.calls[0][0].data.kind).toBe(kind);
  expect(put).toHaveBeenCalledWith(url, file, { headers });
  expect(request.mock.calls[1][0].url).toMatch(/\/assets\/asset\/complete$/);
});

test('downloads a blob without forwarding the API authorization header', async () => {
  const blob = new Blob(['value']);
  const url = 'https://invoice-ledger-data-example.s3.us-east-1.amazonaws.com/users/example/logo.png';
  request.mockResolvedValueOnce({ status: 200, data: { url } });
  get.mockResolvedValueOnce({ data: blob });
  expect(await assets.download('asset')).toBe(blob);
  expect(get).toHaveBeenCalledWith(url, { responseType: 'blob', signal: undefined });
});

test('calls cloud storage directly with no API authorization header', async () => {
  const url = 'https://invoice-ledger-data-example.s3.us-east-1.amazonaws.com/users/example/logo.png?signature=example';
  request.mockResolvedValueOnce({status: 200, data: {url}});
  get.mockResolvedValueOnce({data: new Blob(['test'])});
  await assets.download('asset');
  expect(get).toHaveBeenCalledWith(url, {responseType: 'blob', signal: undefined});
});
test('normalizes the session URL with a trailing stage slash', async () => {
  process.env.REACT_APP_BASE_URL = 'https://example.execute-api.us-east-1.amazonaws.com/prod/';
  request.mockResolvedValueOnce({status: 200, data: {owner: 'tenant-a'}});
  await api('/session');
  expect(request.mock.calls[0][0].url).toBe('https://example.execute-api.us-east-1.amazonaws.com/prod/api/session');
});
test('explains invalid dates without exposing raw schema JSON', () => {
  const result = snapshotSchema.safeParse({ metadata: { issueDate: '2026-02-30' } });
  if (result.success) throw new Error('Invalid date was accepted.');
  expect(errorText(result.error)).toBe('Check issue date. Enter a valid calendar date.');
});

test('pauses deletion until the recoverable Trash deployment is enabled',async()=>{
 const previous=process.env.REACT_APP_TRASH_ENABLED;process.env.REACT_APP_TRASH_ENABLED='false';
 try { await expect(invoices.delete('bill',1)).rejects.toThrow('paused');expect(request).not.toHaveBeenCalled(); }
 finally { if(previous===undefined)delete process.env.REACT_APP_TRASH_ENABLED;else process.env.REACT_APP_TRASH_ENABLED=previous; }
});
test('enabled Trash deletion sends the displayed version for conflict protection',async()=>{
 const previous=process.env.REACT_APP_TRASH_ENABLED;process.env.REACT_APP_TRASH_ENABLED='true';
 request.mockResolvedValueOnce({status:204,data:undefined});
 try {await invoices.delete('bill',3);expect(request).toHaveBeenCalledWith(expect.objectContaining({method:'DELETE',data:{version:3}}));}
 finally {if(previous===undefined)delete process.env.REACT_APP_TRASH_ENABLED;else process.env.REACT_APP_TRASH_ENABLED=previous;}
});
