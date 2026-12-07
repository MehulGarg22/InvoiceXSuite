import axios from 'axios';
import sample from './recovery-parity.json';
import { recoveryApi } from './recoveryApi';
import { getSession } from '../loginAuth/auth';
jest.mock('axios', () => ({ request: jest.fn() }));
jest.mock('../loginAuth/auth', () => ({ getSession: jest.fn() }));
jest.mock('../../services/api', () => ({ development: false, ApiError: class extends Error { constructor(mockStatus: number, mockMessage: string) { super(mockMessage); } } }));
const original = process.env.REACT_APP_MSME_PETITIONS_BASE_URL;
afterAll(() => { if (original === undefined) delete process.env.REACT_APP_MSME_PETITIONS_BASE_URL; else process.env.REACT_APP_MSME_PETITIONS_BASE_URL = original; });
beforeEach(() => {
  jest.clearAllMocks(); process.env.REACT_APP_MSME_PETITIONS_BASE_URL = 'https://cases.example.test/prod';
  (getSession as jest.Mock).mockResolvedValue({ getIdToken: () => ({ getJwtToken: () => 'synthetic-id-token' }) });
});
test('uses the separate configured API and ID token, with validated pagination', async () => {
  (axios.request as jest.Mock).mockResolvedValue({ status: 200, data: { items: [sample], cursor: null } });
  expect(await recoveryApi.list()).toHaveLength(1);
  expect(axios.request).toHaveBeenCalledWith(expect.objectContaining({ url: 'https://cases.example.test/prod/api/msmepetitions/recoveries', headers: { Authorization: 'Bearer synthetic-id-token' } }));
});
test('never falls back to the invoice API in production or sends unsigned requests', async () => {
  delete process.env.REACT_APP_MSME_PETITIONS_BASE_URL;
  await expect(recoveryApi.list()).rejects.toThrow('not connected'); expect(axios.request).not.toHaveBeenCalled();
  process.env.REACT_APP_MSME_PETITIONS_BASE_URL = 'https://cases.example.test/prod';
  (getSession as jest.Mock).mockResolvedValue(null);
  await expect(recoveryApi.list()).rejects.toThrow('Sign in'); expect(axios.request).not.toHaveBeenCalled();
});

test('explicit local development uses only the loopback proxy even if a hosted URL is configured', async () => {
  const service = jest.requireMock('../../services/api'); service.development = true;
  try {
    (axios.request as jest.Mock).mockResolvedValue({ status: 200, data: { items: [], cursor: null } });
    await recoveryApi.list();
    expect(axios.request).toHaveBeenCalledWith(expect.objectContaining({ url: '/api/msmepetitions/recoveries', headers: {} }));
    expect(getSession).not.toHaveBeenCalled();
  } finally { service.development = false; }
});

test('hosted localhost sends the ID token to its same-origin case proxy', async () => {
  const env = process.env as Record<string, string | undefined>;
  const mode = env.NODE_ENV, hosted = env.REACT_APP_INVOICE_LEDGER_HOSTED_DEV;
  env.NODE_ENV = 'development'; env.REACT_APP_INVOICE_LEDGER_HOSTED_DEV = 'true';
  try {
    (axios.request as jest.Mock).mockResolvedValue({ status: 200, data: { items: [], cursor: null } });
    await recoveryApi.list();
    expect(axios.request).toHaveBeenCalledWith(expect.objectContaining({ url: '/api/msmepetitions/recoveries', headers: { Authorization: 'Bearer synthetic-id-token' } }));
  } finally {
    if (mode === undefined) delete env.NODE_ENV; else env.NODE_ENV = mode;
    if (hosted === undefined) delete env.REACT_APP_INVOICE_LEDGER_HOSTED_DEV; else env.REACT_APP_INVOICE_LEDGER_HOSTED_DEV = hosted;
  }
});
