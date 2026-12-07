import { act, renderHook, waitFor } from '@testing-library/react';
import { AuthProvider, useAuth } from './authContext';
import * as auth from './auth';
import { api } from '../../services/api';

jest.mock('./auth', () => ({
  getSessionExpiresAt: jest.fn(() => null), sessionDeadlineKey: 'invoice-ledger:session:test:expiresAt',
  getSession: jest.fn(), getCurrentUser: jest.fn(), signIn: jest.fn(), signOut: jest.fn(),
  forgotPassword: jest.fn(), confirmPassword: jest.fn(), completeNewPassword: jest.fn(), completeMfa: jest.fn(),
}));
jest.mock('../../services/api', () => ({ api: jest.fn(), development: false, errorText: String }));

test('derives the active owner from the authenticated API session on each sign in', async () => {
  (auth.getSession as jest.Mock).mockResolvedValue(null);
  (auth.signIn as jest.Mock).mockResolvedValue(null);
  (auth.signOut as jest.Mock).mockResolvedValue(undefined);
  (api as jest.Mock).mockResolvedValueOnce({ owner: 'tenant-a' }).mockResolvedValueOnce({ owner: 'tenant-b' });
  const { result } = renderHook(useAuth, { wrapper: AuthProvider });
  await waitFor(() => expect(result.current.isLoading).toBe(false));
  expect(result.current.owner).toBeNull();
  await act(async () => { await result.current.signIn('first@example.com', 'password'); });
  expect(result.current.owner).toBe('tenant-a');
  await act(async () => { await result.current.signOut(); });
  expect(auth.signOut).toHaveBeenCalledWith('tenant-a');
  await act(async () => { await result.current.signIn('second@example.com', 'password'); });
  expect(result.current.owner).toBe('tenant-b');
});

test('forwards password reset without creating a workspace session', async () => {
  (api as jest.Mock).mockClear();
  (auth.getSession as jest.Mock).mockResolvedValue(null);
  (auth.forgotPassword as jest.Mock).mockResolvedValue(undefined);
  (auth.confirmPassword as jest.Mock).mockResolvedValue(undefined);
  const { result } = renderHook(useAuth, { wrapper: AuthProvider });
  await waitFor(() => expect(result.current.isLoading).toBe(false));
  await result.current.forgotPassword('sample@example.com');
  await result.current.confirmPassword('sample@example.com', '000000', 'new password');
  expect(auth.forgotPassword).toHaveBeenCalledWith('sample@example.com');
  expect(auth.confirmPassword).toHaveBeenCalledWith('sample@example.com', '000000', 'new password');
  expect(api).not.toHaveBeenCalled();
});

describe('persistent session checks and mobile wake recovery', () => {
  beforeEach(() => {
    jest.useFakeTimers(); jest.clearAllMocks();
    (auth.getSession as jest.Mock).mockResolvedValue({});
    (auth.getSessionExpiresAt as jest.Mock).mockReturnValue(Date.now() + 190 * 60 * 1000);
    (api as jest.Mock).mockResolvedValue({ owner: 'tenant-a' });
  });
  afterEach(() => { jest.useRealTimers(); jest.restoreAllMocks(); });
  async function open() {
    const state = renderHook(useAuth, { wrapper: AuthProvider });
    await act(async () => { await Promise.resolve(); });
    expect(state.result.current.owner).toBe('tenant-a');
    return state;
  }
  test('checks every minute and recovers on visible, focus and online events without logging out for network failures', async () => {
    const { result, unmount } = await open();
    (auth.getSession as jest.Mock).mockRejectedValue(new Error('Offline'));
    await act(async () => { jest.advanceTimersByTime(60_000); });
    expect(result.current.owner).toBe('tenant-a');
    (auth.getSession as jest.Mock).mockResolvedValue({});
    const visibility = jest.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    jest.mocked(auth.getSession).mockClear();
    await act(async () => { document.dispatchEvent(new Event('visibilitychange')); });
    expect(auth.getSession).not.toHaveBeenCalled();
    visibility.mockReturnValue('visible');
    for (const [target, event] of [[document, 'visibilitychange'], [window, 'focus'], [window, 'online']] as const) {
      await act(async () => { target.dispatchEvent(new Event(event)); });
    }
    expect(auth.getSession).toHaveBeenCalledTimes(3);
    expect(result.current.owner).toBe('tenant-a');
    unmount(); jest.mocked(auth.getSession).mockClear();
    await act(async () => { window.dispatchEvent(new Event('focus')); jest.advanceTimersByTime(60_000); });
    expect(auth.getSession).not.toHaveBeenCalled();
  });
  test('checks expiration on wake after browser sleep and ends an expired session', async () => {
    const { result } = await open();
    jest.setSystemTime(Date.now() + 191 * 60 * 1000);
    (auth.getSession as jest.Mock).mockResolvedValue(null);
    await act(async () => { document.dispatchEvent(new Event('visibilitychange')); window.dispatchEvent(new Event('focus')); });
    expect(result.current.owner).toBeNull(); expect(result.current.error).toContain('expired');
  });
  test.each(['NotAuthorizedException', 'UserNotFoundException'])('ends the session when Cognito rejects it with %s', async name => {
    const { result } = await open();
    (auth.getSession as jest.Mock).mockRejectedValue(Object.assign(new Error('Rejected'), { name }));
    await act(async () => { window.dispatchEvent(new Event('online')); });
    expect(result.current.owner).toBeNull();
  });
  test('expiration is enforced even while a network refresh is stalled', async () => {
    const { result } = await open();
    (auth.getSession as jest.Mock).mockReturnValue(new Promise(() => {}));
    await act(async () => { window.dispatchEvent(new Event('focus')); });
    expect(result.current.owner).toBe('tenant-a');
    jest.setSystemTime(Date.now() + 191 * 60 * 1000);
    await act(async () => { window.dispatchEvent(new Event('focus')); });
    expect(result.current.owner).toBeNull();
  });
  test('runs the expiry check at the exact deadline even between minute ticks', async () => {
    (auth.getSessionExpiresAt as jest.Mock).mockReturnValue(Date.now() + 500);
    const { result } = await open();
    (auth.getSession as jest.Mock).mockResolvedValue(null);
    await act(async () => { jest.advanceTimersByTime(500); });
    expect(result.current.owner).toBeNull();
  });
});
