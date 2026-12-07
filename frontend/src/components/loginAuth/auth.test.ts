import type { IAuthenticationCallback } from 'amazon-cognito-identity-js';

const mockUser = {
  getSession: jest.fn(), refreshSession: jest.fn(),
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
const mockPoolOptions = jest.fn();
const mockUserOptions = jest.fn();

jest.mock('amazon-cognito-identity-js', () => ({
  CognitoUser: function (options: unknown) { mockUserOptions(options); return mockUser; },
  CognitoUserPool: function (options: unknown) { mockPoolOptions(options); return { getCurrentUser: () => mockUser, signUp: mockSignUp }; },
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
afterEach(() => { localStorage.clear(); sessionStorage.clear(); jest.restoreAllMocks(); jest.clearAllMocks(); });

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
  expect(mockPoolOptions).toHaveBeenCalledWith(expect.objectContaining({ Storage: localStorage }));
  expect(mockUserOptions).toHaveBeenCalledWith(expect.objectContaining({ Storage: localStorage }));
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

function session(expiration = Date.now() / 1000 + 3600, authenticatedAt = Date.now() / 1000) {
  return { getIdToken: () => ({ getExpiration: () => expiration, getIssuedAt: () => authenticatedAt,
    decodePayload: () => ({ auth_time: authenticatedAt }) }), getRefreshToken: () => 'synthetic-refresh' };
}
async function signedIn() {
  const auth = await loadAuth();
  mockUser.authenticateUser.mockImplementation((_details, cb) => cb.onSuccess({}));
  await auth.signIn('sample@example.test', '123456');
  return auth;
}

test('persists a fixed 190-minute session across reloads and expires it even with valid JWTs', async () => {
  const now = Date.now(), clock = jest.spyOn(Date, 'now').mockReturnValue(now);
  const auth = await signedIn();
  expect(auth.sessionWindowMs).toBe(190 * 60 * 1000);
  const deadline = now + auth.sessionWindowMs;
  expect(localStorage.getItem(auth.sessionDeadlineKey)).toBe(String(deadline));
  expect(sessionStorage.getItem(auth.sessionDeadlineKey)).toBeNull();
  mockUser.getSession.mockImplementation(done => done(null, session(deadline / 1000 + 3600)));
  clock.mockReturnValue(deadline - 1);
  await expect(auth.getSession()).resolves.toBeTruthy();
  expect(auth.getSessionExpiresAt()).toBe(deadline);
  localStorage.setItem('CognitoIdentityServiceProvider.test-client.LastAuthUser', 'sample');
  // Import a fresh module to simulate restarting the app in another tab.
  jest.resetModules(); const restored = await loadAuth();
  await expect(restored.getSession()).resolves.toBeTruthy();
  expect(restored.getSessionExpiresAt()).toBe(deadline);
  clock.mockReturnValue(deadline);
  await expect(restored.getSession()).resolves.toBeNull();
  expect(localStorage.getItem('CognitoIdentityServiceProvider.test-client.LastAuthUser')).toBeNull();
  expect(restored.getSessionExpiresAt()).toBeNull();
});

test('refreshes five minutes early, deduplicates concurrent calls and never extends the window', async () => {
  const auth = await signedIn(), deadline = auth.getSessionExpiresAt();
  const current = session(Date.now() / 1000 + 300), refreshed = session();
  mockUser.getSession.mockImplementation(done => done(null, current));
  let done!: (error: null, value: unknown) => void;
  mockUser.refreshSession.mockImplementation((_token, callback) => { done = callback; });
  const first = auth.getSession(), second = auth.getSession();
  expect(first).toBe(second);
  expect(mockUser.refreshSession).toHaveBeenCalledTimes(1);
  done(null, refreshed);
  await expect(first).resolves.toBe(refreshed);
  expect(auth.getSessionExpiresAt()).toBe(deadline);
});

test('a temporary refresh failure preserves persistent credentials for recovery', async () => {
  const auth = await signedIn(), deadline = auth.getSessionExpiresAt();
  localStorage.setItem('CognitoIdentityServiceProvider.test-client.LastAuthUser', 'sample');
  mockUser.getSession.mockImplementation(done => done(null, session(Date.now() / 1000 + 30)));
  const network = new Error('Network unavailable');
  mockUser.refreshSession.mockImplementation((_token, done) => done(network));
  await expect(auth.getSession()).rejects.toBe(network);
  expect(auth.getSessionExpiresAt()).toBe(deadline);
  expect(localStorage.getItem('CognitoIdentityServiceProvider.test-client.LastAuthUser')).toBe('sample');
  mockUser.refreshSession.mockImplementation((_token, done) => done(null, session()));
  await expect(auth.getSession()).resolves.toBeTruthy();
});

test.each(['NotAuthorizedException', 'UserNotFoundException'])('clears rejected credentials for %s', async name => {
  const auth = await signedIn();
  localStorage.setItem('CognitoIdentityServiceProvider.test-client.LastAuthUser', 'sample');
  mockUser.getSession.mockImplementation(done => done(null, session(Date.now() / 1000 + 30)));
  mockUser.refreshSession.mockImplementation((_token, done) => done(Object.assign(new Error('Rejected'), { name })));
  await expect(auth.getSession()).rejects.toMatchObject({ name });
  expect(auth.getSessionExpiresAt()).toBeNull();
  expect(localStorage.getItem('CognitoIdentityServiceProvider.test-client.LastAuthUser')).toBeNull();
});

test('sign out clears this app local and legacy session tokens while preserving unrelated clients', async () => {
  mockUser.signOut.mockImplementation((done: () => void) => done());
  const auth = await signedIn();
  for (const storage of [localStorage, sessionStorage]) {
    storage.setItem('CognitoIdentityServiceProvider.test-client.sample.idToken', 'synthetic');
    storage.setItem('CognitoIdentityServiceProvider.other-client.sample.idToken', 'other');
  }
  await auth.signOut();
  expect(auth.getSessionExpiresAt()).toBeNull();
  for (const storage of [localStorage, sessionStorage]) {
    expect(storage.getItem('CognitoIdentityServiceProvider.test-client.sample.idToken')).toBeNull();
    expect(storage.getItem('CognitoIdentityServiceProvider.other-client.sample.idToken')).toBe('other');
  }
});

test('legacy sessions use original authentication time rather than extending the session on reload', async () => {
  const auth = await loadAuth(), now = Date.now();
  mockUser.getSession.mockImplementation(done => done(null, session(now / 1000 + 3600, (now - 180 * 60 * 1000) / 1000)));
  await auth.getSession();
  expect(auth.getSessionExpiresAt()).toBe(now + 10 * 60 * 1000);
});


function ownerSession(owner = 'synthetic-owner') {
  return { ...session(), getIdToken: () => ({ ...session().getIdToken(), decodePayload: () => ({ sub: owner, auth_time: Date.now() / 1000 }) }) };
}
async function preparePasswordCheck() {
  mockUser.getUsername.mockReturnValue('sample@example.com');
  const auth = await signedIn();
  mockUser.getSession.mockImplementation(done => done(null, ownerSession()));
  return auth;
}
test('verifies the current password in isolated storage without replacing tokens or extending the session', async () => {
  const auth = await preparePasswordCheck();
  const deadline = auth.getSessionExpiresAt();
  const tokenKey = 'CognitoIdentityServiceProvider.test-client.synthetic.idToken';
  localStorage.setItem(tokenKey, 'existing-synthetic-token');
  mockUser.authenticateUser.mockImplementation((_details, cb) => cb.onSuccess(ownerSession()));
  await expect(auth.verifyCurrentPassword('synthetic-password', 'synthetic-owner')).resolves.toBeUndefined();
  const options = mockUserOptions.mock.calls.slice(-1)[0][0];
  expect(options.Username).toBe('sample@example.com'); expect(options.Storage).not.toBe(localStorage);
  expect(options.Storage).not.toBe(sessionStorage);
  expect(localStorage.getItem(tokenKey)).toBe('existing-synthetic-token');
  expect(auth.getSessionExpiresAt()).toBe(deadline);
});
test('rejects incorrect passwords, mismatched owners and unresolved Cognito challenges', async () => {
  const auth = await preparePasswordCheck();
  const failure = Object.assign(new Error('Wrong password'), { name: 'NotAuthorizedException' });
  mockUser.authenticateUser.mockImplementation((_details, cb) => cb.onFailure(failure));
  await expect(auth.verifyCurrentPassword('wrong', 'synthetic-owner')).rejects.toBe(failure);
  mockUser.authenticateUser.mockImplementation((_details, cb) => cb.onSuccess(ownerSession('another-owner')));
  await expect(auth.verifyCurrentPassword('synthetic-password', 'synthetic-owner')).rejects.toThrow('session changed');
  mockUser.authenticateUser.mockImplementation((_details, cb) => cb.mfaRequired('SMS_MFA', {}));
  await expect(auth.verifyCurrentPassword('synthetic-password', 'synthetic-owner')).rejects.toThrow('additional sign-in step');
  mockUser.authenticateUser.mockClear();
  await expect(auth.verifyCurrentPassword('synthetic-password', 'another-owner')).rejects.toThrow('Sign in again');
  expect(mockUser.authenticateUser).not.toHaveBeenCalled();
});
