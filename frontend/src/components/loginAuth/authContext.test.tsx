import { act, renderHook, waitFor } from '@testing-library/react';
import { AuthProvider, useAuth } from './authContext';
import * as auth from './auth';
import { api } from '../../services/api';

jest.mock('./auth', () => ({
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
