import type { IAuthenticationCallback } from 'amazon-cognito-identity-js';

const mockUser = {
  getUsername: jest.fn(() => 'sample@example.com'),
  setAuthenticationFlowType: jest.fn(),
  authenticateUser: jest.fn(),
  completeNewPasswordChallenge: jest.fn(),
  sendMFACode: jest.fn(),
  forgotPassword: jest.fn(),
  confirmPassword: jest.fn(),
  confirmRegistration: jest.fn(),
  resendConfirmationCode: jest.fn(),
  signOut: jest.fn((done: () => void) => done()),
};

const mockSignUp = jest.fn();

jest.mock('amazon-cognito-identity-js', () => ({
  CognitoUser: function () { return mockUser; },
  CognitoUserPool: function () { return { getCurrentUser: () => mockUser, signUp: mockSignUp }; },
  AuthenticationDetails: jest.fn(),
  CognitoUserAttribute: function (data: { Name: string; Value: string }) { return { getName: () => data.Name, getValue: () => data.Value }; },
}));

const savedEnv = { ...process.env };
async function loadAuth() {
  process.env.REACT_APP_USER_POOL_ID = 'us-east-1_TestPool';
  process.env.REACT_APP_CLIENT_ID = 'test-client';
  return import('./auth');
}
afterAll(() => { process.env = savedEnv; });
afterEach(() => { localStorage.clear(); sessionStorage.clear(); jest.clearAllMocks(); });

test('uses SRP and continues Cognito new-password and both MFA challenges', async () => {
  const auth = await loadAuth();
  mockUser.authenticateUser.mockImplementation((_details, cb: IAuthenticationCallback) => {
    cb.newPasswordRequired?.({}, ['name']);
  });
  mockUser.completeNewPasswordChallenge.mockImplementation((_password, _attributes, cb: IAuthenticationCallback) => {
    cb.totpRequired?.('SOFTWARE_TOKEN_MFA', {});
  });
  mockUser.sendMFACode.mockImplementation((_code, cb: IAuthenticationCallback) => {
    cb.onSuccess({} as never);
  });
  const challenge = await auth.signIn('sample@example.com', 'old password');
  expect(mockUser.setAuthenticationFlowType).toHaveBeenCalledWith('USER_SRP_AUTH');
  if (challenge?.kind !== 'password') throw new Error('Expected a password challenge.');
  const mfa = await auth.completeNewPassword(challenge, 'new password', { name: 'Example User' });
  if (mfa?.kind !== 'SOFTWARE_TOKEN_MFA') throw new Error('Expected TOTP.');
  await expect(auth.completeMfa(mfa, '000000')).resolves.toBeNull();
  mockUser.authenticateUser.mockImplementation((_details, cb: IAuthenticationCallback) => {
    cb.mfaRequired?.('SMS_MFA', {});
  });
  expect((await auth.signIn('sample@example.com', 'new password'))?.kind).toBe('SMS_MFA');
});

test('requests and confirms password reset and clears only the active tenant draft keys', async () => {
  const auth = await loadAuth();
  mockUser.signOut.mockImplementation((done: () => void) => done());
  mockUser.forgotPassword.mockImplementation(cb => cb.inputVerificationCode());
  mockUser.confirmPassword.mockImplementation((_code, _password, cb) => cb.onSuccess());
  await auth.forgotPassword('sample@example.com');
  await auth.confirmPassword('sample@example.com', ' 000000 ', 'new password');
  expect(mockUser.confirmPassword.mock.calls[0].slice(0, 2)).toEqual(['000000', 'new password']);
  localStorage.setItem('invoice-ledger:draft:tenant-a:doc', 'private');
  localStorage.setItem('invoice-ledger:draft:tenant-b:doc', 'separate');
  localStorage.setItem('invoice-ledger:draft:tenant-ab:doc', 'separate too');
  await auth.signOut('tenant-a');
  expect(localStorage.getItem('invoice-ledger:draft:tenant-a:doc')).toBeNull();
  expect(localStorage.getItem('invoice-ledger:draft:tenant-b:doc')).toBe('separate');
  expect(localStorage.getItem('invoice-ledger:draft:tenant-ab:doc')).toBe('separate too');
});

test('signs up with trimmed email and optional name attributes without creating a session', async () => {
  const auth = await loadAuth();
  mockSignUp.mockImplementation((_email, _password, _attributes, _validation, done) => done(null, { userConfirmed: false }));
  await expect(auth.signUp(' sample@example.test ', 'Password-example-42', ' Example User ')).resolves.toEqual({ userConfirmed: false });
  const [email, password, attributes] = mockSignUp.mock.calls[0];
  expect(email).toBe('sample@example.test'); expect(password).toBe('Password-example-42');
  expect(attributes.map((attribute: { getName: () => string; getValue: () => string }) => [attribute.getName(), attribute.getValue()])).toEqual([
    ['email', 'sample@example.test'], ['name', 'Example User'],
  ]);
  await auth.signUp('sample@example.test', 'Password-example-42');
  expect(mockSignUp.mock.calls[1][2]).toHaveLength(1);
  expect(mockUser.authenticateUser).not.toHaveBeenCalled();
});

test('confirms email codes and requests a replacement verification code', async () => {
  const auth = await loadAuth();
  mockUser.confirmRegistration.mockImplementation((_code, _forceAliasCreation, done) => done(null, 'SUCCESS'));
  mockUser.resendConfirmationCode.mockImplementation(done => done(null, {}));
  await expect(auth.confirmSignUp(' sample@example.test ', ' 123456 ')).resolves.toBeUndefined();
  expect(mockUser.confirmRegistration).toHaveBeenCalledWith('123456', false, expect.any(Function));
  await expect(auth.resendSignUpCode(' sample@example.test ')).resolves.toBeUndefined();
  expect(mockUser.resendConfirmationCode).toHaveBeenCalledTimes(1);
});

test('surfaces disabled self-registration and preserves Cognito password and verification errors', async () => {
  const auth = await loadAuth();
  mockSignUp.mockImplementation((_email, _password, _attributes, _validation, done) => done(new Error('SignUp is not permitted for this user pool')));
  await expect(auth.signUp('sample@example.test', 'Password-example-42')).rejects.toThrow('Account creation is disabled');
  const passwordError = new Error('Password does not meet the configured policy.');
  mockSignUp.mockImplementation((_email, _password, _attributes, _validation, done) => done(passwordError));
  await expect(auth.signUp('sample@example.test', 'weak')).rejects.toBe(passwordError);
  const codeError = new Error('Invalid verification code.');
  mockUser.confirmRegistration.mockImplementation((_code, _forceAliasCreation, done) => done(codeError));
  await expect(auth.confirmSignUp('sample@example.test', 'wrong')).rejects.toBe(codeError);
  mockUser.resendConfirmationCode.mockImplementation(done => done(codeError));
  await expect(auth.resendSignUpCode('sample@example.test')).rejects.toBe(codeError);
});
