import { act, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { settingsSchema } from '../../models/invoice';
import { settings } from '../../services/api';
import { useAuth } from '../loginAuth/authContext';
import { WorkspaceBootstrap } from './Workspace';

jest.mock('../loginAuth/authContext', () => ({ useAuth: jest.fn() }));
jest.mock('../../services/api', () => ({ settings: { get: jest.fn() }, errorText: String }));

test('keeps one loader mounted across authentication and settings, then opens the workspace', async () => {
  let resolveSettings!: (value: unknown) => void;
  (settings.get as jest.Mock).mockReturnValue(new Promise(resolve => { resolveSettings = resolve; }));
  (useAuth as jest.Mock).mockReturnValue({ owner: null, isLoading: true });
  const content = <MemoryRouter><WorkspaceBootstrap><p>Ready workspace</p></WorkspaceBootstrap></MemoryRouter>;
  const { rerender } = render(content);
  const loader = screen.getByRole('status');
  (useAuth as jest.Mock).mockReturnValue({ owner: 'test-owner', isLoading: false });
  rerender(<MemoryRouter><WorkspaceBootstrap><p>Ready workspace</p></WorkspaceBootstrap></MemoryRouter>);
  expect(screen.getByRole('status')).toBe(loader);
  expect(screen.queryByText('Opening your workspace…')).toBeNull();
  await act(async () => resolveSettings(settingsSchema.parse({})));
  expect(screen.queryByRole('status')).toBeNull();
  expect(screen.getByText('Ready workspace')).toBeTruthy();
});

test('a settings failure remains actionable and signing out still opens the landing route', async () => {
  (settings.get as jest.Mock).mockRejectedValue(new Error('Cannot load settings'));
  (useAuth as jest.Mock).mockReturnValue({ owner: 'test-owner', isLoading: false });
  const { rerender } = render(<MemoryRouter><WorkspaceBootstrap><p>Sign in</p></WorkspaceBootstrap></MemoryRouter>);
  await screen.findByRole('heading', { name: 'Workspace unavailable' });
  expect(screen.getByRole('button', { name: 'Retry' })).toBeTruthy();
  (useAuth as jest.Mock).mockReturnValue({ owner: null, isLoading: false });
  rerender(<MemoryRouter><WorkspaceBootstrap><p>Sign in</p></WorkspaceBootstrap></MemoryRouter>);
  expect(screen.getByText('Sign in')).toBeTruthy();
});
