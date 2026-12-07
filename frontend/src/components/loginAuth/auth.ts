import { AuthenticationDetails, CognitoUserAttribute, CognitoUser, CognitoUserPool, type CognitoUserSession, type IAuthenticationCallback } from 'amazon-cognito-identity-js';

const poolId = process.env.REACT_APP_USER_POOL_ID;
const clientId = process.env.REACT_APP_CLIENT_ID;
export const sessionWindowMs = 190 * 60 * 1000;
export const sessionDeadlineKey = 'invoice-ledger:session:' + clientId + ':expiresAt';
const cognitoPrefix = 'CognitoIdentityServiceProvider.' + clientId + '.';
export function getSessionExpiresAt(): number | null {
  const value = Number(localStorage.getItem(sessionDeadlineKey));
  return Number.isFinite(value) && value > 0 ? value : null;
}
function clearStoredAuth() {
  for (const storage of [localStorage, sessionStorage]) {
    for (const key of Object.keys(storage)) {
      if (key.startsWith(cognitoPrefix) || /^invoice-ledger:(session|verifier|state):/.test(key)) storage.removeItem(key);
    }
  }
}
const terminalAuthError = (error: unknown) => error instanceof Object && 'name' in error
  && (error.name === 'NotAuthorizedException' || error.name === 'UserNotFoundException');
let pool: CognitoUserPool | undefined;
function userPool() {
  if (!poolId?.startsWith('us-east-1_') || !clientId) throw new Error('Configure the InvoiceLedger Cognito user pool and app client.');
  // Migrate an existing tab session once; subsequent tabs use the shared persistent store.
  if (!localStorage.getItem(cognitoPrefix + 'LastAuthUser') && sessionStorage.getItem(cognitoPrefix + 'LastAuthUser')) {
    for (const key of Object.keys(sessionStorage)) if (key.startsWith(cognitoPrefix)) {
      localStorage.setItem(key, sessionStorage.getItem(key)!); sessionStorage.removeItem(key);
    }
  }
  return pool ??= new CognitoUserPool({ UserPoolId: poolId, ClientId: clientId, Storage: localStorage });
}
export const getCurrentUser = () => userPool().getCurrentUser();

export type Challenge =
  | { kind: 'password'; fields: string[]; user: CognitoUser }
  | { kind: 'SMS_MFA' | 'SOFTWARE_TOKEN_MFA'; user: CognitoUser };

function authenticate(user: CognitoUser, run: (callbacks: IAuthenticationCallback) => void) {
  return new Promise<Challenge | null>((resolve, reject) => {
    const unsupported = () => reject(new Error('This Cognito sign-in challenge is unavailable in InvoiceLedger.'));
    run({
      onSuccess: () => {
        try { localStorage.setItem(sessionDeadlineKey, String(Date.now() + sessionWindowMs)); resolve(null); }
        catch (error) { reject(error); }
      }, onFailure: reject,
      newPasswordRequired: (attributes, required: string[]) => resolve({
        kind: 'password', user, fields: required.filter(name => !attributes[name]),
      }),
      mfaRequired: () => resolve({ kind: 'SMS_MFA', user }),
      totpRequired: () => resolve({ kind: 'SOFTWARE_TOKEN_MFA', user }),
      customChallenge: unsupported, selectMFAType: unsupported, mfaSetup: unsupported,
    });
  });
}

export function signIn(email: string, password: string) {
  const user = new CognitoUser({ Username: email.trim(), Pool: userPool(), Storage: localStorage });
  user.setAuthenticationFlowType('USER_SRP_AUTH');
  const details = new AuthenticationDetails({ Username: user.getUsername(), Password: password });
  return authenticate(user, callbacks => user.authenticateUser(details, callbacks));
}

// Recheck credentials without replacing the active session or extending its deadline.
export async function verifyCurrentPassword(password: string, owner: string): Promise<void> {
  if (!password || !owner) throw new Error('Enter your sign-in password.');
  const session = await getSession();
  const current = getCurrentUser();
  if (!current || !session || session.getIdToken().decodePayload().sub !== owner) {
    throw new Error('Sign in again before viewing saved clients.');
  }
  const values = new Map<string, string>();
  const storage = {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => { values.set(key, value); },
    removeItem: (key: string) => { values.delete(key); },
    clear: () => { values.clear(); },
  };
  const isolatedPool = new CognitoUserPool({ UserPoolId: poolId!, ClientId: clientId!, Storage: storage });
  const user = new CognitoUser({ Username: current.getUsername(), Pool: isolatedPool, Storage: storage });
  user.setAuthenticationFlowType('USER_SRP_AUTH');
  try {
    await new Promise<void>((resolve, reject) => {
      const challenge = () => reject(new Error('Your account requires an additional sign-in step that is not supported in this password check. Your client list will stay hidden.'));
      user.authenticateUser(new AuthenticationDetails({ Username: current.getUsername(), Password: password }), {
        onSuccess: verified => {
          const deadline = getSessionExpiresAt();
          if (verified.getIdToken().decodePayload().sub !== owner || deadline === null || Date.now() >= deadline
            || getCurrentUser()?.getUsername() !== current.getUsername()) {
            reject(new Error('Your session changed. Sign in again before viewing saved clients.'));
          } else resolve();
        },
        onFailure: reject,
        newPasswordRequired: challenge, mfaRequired: challenge, totpRequired: challenge,
        customChallenge: challenge, selectMFAType: challenge, mfaSetup: challenge,
      });
    });
  } finally { values.clear(); }
}

export function completeNewPassword(challenge: Extract<Challenge, { kind: 'password' }>, password: string, values: Record<string, string>) {
  const required = Object.fromEntries(challenge.fields.map(name => [name, values[name]]));
  return authenticate(challenge.user, callbacks => challenge.user.completeNewPasswordChallenge(password, required, callbacks));
}

export function completeMfa(challenge: Exclude<Challenge, { kind: 'password' }>, code: string) {
  return authenticate(challenge.user, callbacks => challenge.user.sendMFACode(code, callbacks, challenge.kind));
}

export function signUp(email: string, password: string, name?: string) {
  const username = email.trim();
  const attributes = [new CognitoUserAttribute({ Name: 'email', Value: username })];
  if (name?.trim()) attributes.push(new CognitoUserAttribute({ Name: 'name', Value: name.trim() }));
  return new Promise<{ userConfirmed: boolean }>((resolve, reject) => userPool().signUp(username, password, attributes, [], (error, result) => {
    if (error) {
      if (/sign.?up.*(?:not permitted|not allowed|disabled)|self.?registration.*disabled/i.test(error.message)) {
        reject(new Error('Account creation is disabled for this workspace. Contact the administrator for an account.'));
      } else reject(error);
    } else if (!result) reject(new Error('Account creation did not return a confirmation. Try again.'));
    else resolve({ userConfirmed: result.userConfirmed });
  }));
}

export function confirmSignUp(email: string, code: string) {
  const user = new CognitoUser({ Username: email.trim(), Pool: userPool(), Storage: localStorage });
  return new Promise<void>((resolve, reject) => user.confirmRegistration(code.trim(), false, error => error ? reject(error) : resolve()));
}

export function resendSignUpCode(email: string) {
  const user = new CognitoUser({ Username: email.trim(), Pool: userPool(), Storage: localStorage });
  return new Promise<void>((resolve, reject) => user.resendConfirmationCode(error => error ? reject(error) : resolve()));
}

export function forgotPassword(email: string) {
  const user = new CognitoUser({ Username: email.trim(), Pool: userPool(), Storage: localStorage });
  return new Promise<void>((resolve, reject) => user.forgotPassword({
    onSuccess: () => resolve(), inputVerificationCode: () => resolve(), onFailure: reject,
  }));
}

export function confirmPassword(email: string, code: string, password: string) {
  const user = new CognitoUser({ Username: email.trim(), Pool: userPool(), Storage: localStorage });
  return new Promise<void>((resolve, reject) => user.confirmPassword(code.trim(), password, {
    onSuccess: () => resolve(), onFailure: reject,
  }));
}

let pending: Promise<CognitoUserSession | null> | undefined;
export function getSession(): Promise<CognitoUserSession | null> {
  const deadline = getSessionExpiresAt();
  if (deadline !== null && Date.now() >= deadline) { clearStoredAuth(); return Promise.resolve(null); }
  if (pending) return pending;
  const user = getCurrentUser();
  if (!user) return Promise.resolve(null);
  // API calls, wake events and the minute timer share a single SDK refresh.
  pending = new Promise<CognitoUserSession | null>((resolve, reject) => {
    user.getSession((error: Error | null, session: CognitoUserSession | null) => {
      if (error) { reject(error); return; }
      if (session && getSessionExpiresAt() === null) {
        // Older sessions inherit their original authentication time, never a fresh window on reload.
        const token = session.getIdToken();
        const issued = Number(token.decodePayload().auth_time ?? token.getIssuedAt());
        if (!Number.isFinite(issued) || issued <= 0) { clearStoredAuth(); resolve(null); return; }
        localStorage.setItem(sessionDeadlineKey, String(Math.min(issued * 1000, Date.now()) + sessionWindowMs));
      }
      const expiresAt = getSessionExpiresAt();
      if (expiresAt !== null && Date.now() >= expiresAt) { clearStoredAuth(); resolve(null); return; }
      if (session && session.getIdToken().getExpiration() <= Date.now() / 1000 + 300) {
        user.refreshSession(session.getRefreshToken(), (failure, refreshed) => {
          if (failure) reject(failure); else resolve(refreshed);
        });
      } else resolve(session);
    });
  }).then(session => {
    const expiresAt = getSessionExpiresAt();
    if (expiresAt === null || Date.now() >= expiresAt) { clearStoredAuth(); return null; }
    return session;
  }).catch(error => {
    if (terminalAuthError(error)) clearStoredAuth();
    throw error;
  }).finally(() => { pending = undefined; });
  return pending;
}

export async function signOut(owner?: string) {
  if (owner) {
    for (const key of Object.keys(localStorage)) {
      if (key.startsWith('invoice-ledger:draft:' + owner + ':')) localStorage.removeItem(key);
    }
  }
  try {
    await pending?.catch(() => undefined);
    const user = getCurrentUser();
    if (user) await new Promise<void>(resolve => user.signOut(resolve));
  } finally { clearStoredAuth(); }
}
