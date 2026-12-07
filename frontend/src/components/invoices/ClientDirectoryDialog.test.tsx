import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ClientDirectoryDialog } from './ClientDirectoryDialog';
import { verifyCurrentPassword } from '../loginAuth/auth';
jest.mock('../loginAuth/auth', () => ({ verifyCurrentPassword: jest.fn() }));
beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', ''); };
  HTMLDialogElement.prototype.close = function () { this.removeAttribute('open'); };
});
beforeEach(() => { jest.clearAllMocks(); (verifyCurrentPassword as jest.Mock).mockResolvedValue(undefined); });
function open() { return render(<ClientDirectoryDialog owner="synthetic-owner" close={jest.fn()}><p>Example Private Client</p></ClientDirectoryDialog>); }
function submit() {
  fireEvent.click(screen.getByRole('button', { name: 'Show client list' }));
  fireEvent.change(screen.getByLabelText('Sign-in password'), { target: { value: 'synthetic-password' } });
  fireEvent.submit(screen.getByRole('form', { name: 'Unlock saved clients' }));
}
test('does not render clients before verification and hides them again on request or reopen', async () => {
  const view = open(); expect(screen.queryByText('Example Private Client')).toBeNull();
  submit(); expect(verifyCurrentPassword).toHaveBeenCalledWith('synthetic-password', 'synthetic-owner');
  await screen.findByText('Example Private Client'); expect(screen.queryByLabelText('Sign-in password')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Hide client list' }));
  expect(screen.queryByText('Example Private Client')).toBeNull();
  submit(); await screen.findByText('Example Private Client');
  view.unmount(); open(); expect(screen.queryByText('Example Private Client')).toBeNull();
});
test('incorrect password keeps clients hidden and clears the password', async () => {
  (verifyCurrentPassword as jest.Mock).mockRejectedValue(Object.assign(new Error('Incorrect username or password.'), { name: 'NotAuthorizedException' }));
  open(); submit(); await screen.findByRole('alert');
  expect(screen.queryByText('Example Private Client')).toBeNull();
  expect((screen.getByLabelText('Sign-in password') as HTMLInputElement).value).toBe('');
  await waitFor(() => expect((screen.getByLabelText('Sign-in password') as HTMLInputElement).disabled).toBe(false));
});
test('canceling an in-flight check prevents a late success from revealing clients', async () => {
  let finish!: () => void;
  (verifyCurrentPassword as jest.Mock).mockImplementation(() => new Promise<void>(resolve => { finish = resolve; }));
  open(); submit(); fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
  finish(); await waitFor(() => expect(screen.queryByLabelText('Sign-in password')).toBeNull());
  expect(screen.queryByText('Example Private Client')).toBeNull();
});
