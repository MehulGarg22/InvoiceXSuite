import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { signUp, confirmSignUp, resendSignUpCode } from './loginAuth/auth';
import LandingPage from './landingpage';

jest.mock('./loginAuth/auth', () => ({ signUp: jest.fn(), confirmSignUp: jest.fn(), resendSignUpCode: jest.fn() }));
jest.mock('./loginAuth/authContext', () => ({ useAuth: () => ({ owner: null, isLoading: false, error: '', signIn: jest.fn() }) }));
jest.mock('../services/api', () => ({ development: false, errorText: String }));
beforeEach(() => {
  jest.clearAllMocks();
  (signUp as jest.Mock).mockResolvedValue({ userConfirmed: false });
  (confirmSignUp as jest.Mock).mockResolvedValue(undefined); (resendSignUpCode as jest.Mock).mockResolvedValue(undefined);
});
function start() { render(<MemoryRouter><LandingPage /></MemoryRouter>); fireEvent.click(screen.getByRole('button', { name: 'Create account' })); }
function fill() {
  fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'sample@example.test' } });
  fireEvent.change(screen.getByLabelText('Full name (optional)'), { target: { value: 'Example User' } });
  fireEvent.change(screen.getByLabelText('Password', { exact: true }), { target: { value: 'Password-example-42' } });
  fireEvent.change(screen.getByLabelText('Confirm password'), { target: { value: 'Password-example-42' } });
}
test('creates an account, resends its email code, verifies, and returns to sign in', async () => {
  start(); fill(); fireEvent.submit(screen.getByRole('button', { name: 'Create account' }).closest('form')!);
  await screen.findByRole('heading', { name: 'Verify your email' });
  expect(signUp).toHaveBeenCalledWith('sample@example.test', 'Password-example-42', 'Example User');
  fireEvent.click(screen.getByRole('button', { name: 'Resend code' }));
  await waitFor(() => expect(resendSignUpCode).toHaveBeenCalledWith('sample@example.test'));
  await screen.findByText('A new verification code has been sent.');
  fireEvent.change(screen.getByLabelText('Verification code'), { target: { value: '123456' } });
  fireEvent.submit(screen.getByRole('button', { name: 'Verify email' }).closest('form')!);
  await screen.findByRole('heading', { name: 'Sign in to your workspace' });
  expect(confirmSignUp).toHaveBeenCalledWith('sample@example.test', '123456');
  expect(screen.getByText('Email verified. Sign in to open your workspace.')).toBeTruthy();
});
test('rejects mismatched passwords before Cognito and displays signup failures', async () => {
  start(); fill();
  fireEvent.change(screen.getByLabelText('Confirm password'), { target: { value: 'different' } });
  fireEvent.submit(screen.getByRole('button', { name: 'Create account' }).closest('form')!);
  await screen.findByRole('alert'); expect(signUp).not.toHaveBeenCalled();
  (signUp as jest.Mock).mockRejectedValueOnce(new Error('Account creation is disabled for this workspace.'));
  fireEvent.change(screen.getByLabelText('Confirm password'), { target: { value: 'Password-example-42' } });
  fireEvent.submit(screen.getByRole('button', { name: 'Create account' }).closest('form')!);
  await screen.findByText('Error: Account creation is disabled for this workspace.');
});
