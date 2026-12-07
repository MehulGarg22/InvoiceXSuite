import { AuthenticationDetails, CognitoUserAttribute, CognitoUser, CognitoUserPool, type CognitoUserSession, type IAuthenticationCallback } from 'amazon-cognito-identity-js';

const poolId = process.env.REACT_APP_USER_POOL_ID;
const clientId = process.env.REACT_APP_CLIENT_ID;
let pool: CognitoUserPool | undefined;
function userPool() {
  if (!poolId?.startsWith('us-east-1_') || !clientId) throw new Error('Configure the InvoiceLedger Cognito user pool and app client.');
  return pool ??= new CognitoUserPool({ UserPoolId: poolId, ClientId: clientId, Storage: sessionStorage });
}
export const getCurrentUser = () => userPool().getCurrentUser();

export type Challenge =
  | { kind: 'password'; fields: string[]; user: CognitoUser }
  | { kind: 'SMS_MFA' | 'SOFTWARE_TOKEN_MFA'; user: CognitoUser };

function authenticate(user: CognitoUser, run: (callbacks: IAuthenticationCallback) => void) {
  return new Promise<Challenge | null>((resolve, reject) => {
    const unsupported = () => reject(new Error('This Cognito sign-in challenge is unavailable in InvoiceLedger.'));
    run({
      onSuccess: () => resolve(null), onFailure: reject,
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
  const user = new CognitoUser({ Username: email.trim(), Pool: userPool(), Storage: sessionStorage });
  user.setAuthenticationFlowType('USER_SRP_AUTH');
  const details = new AuthenticationDetails({ Username: user.getUsername(), Password: password });
  return authenticate(user, callbacks => user.authenticateUser(details, callbacks));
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
  const user = new CognitoUser({ Username: email.trim(), Pool: userPool(), Storage: sessionStorage });
  return new Promise<void>((resolve, reject) => user.confirmRegistration(code.trim(), false, error => error ? reject(error) : resolve()));
}

export function resendSignUpCode(email: string) {
  const user = new CognitoUser({ Username: email.trim(), Pool: userPool(), Storage: sessionStorage });
  return new Promise<void>((resolve, reject) => user.resendConfirmationCode(error => error ? reject(error) : resolve()));
}

export function forgotPassword(email: string) {
  const user = new CognitoUser({ Username: email.trim(), Pool: userPool(), Storage: sessionStorage });
  return new Promise<void>((resolve, reject) => user.forgotPassword({
    onSuccess: () => resolve(), inputVerificationCode: () => resolve(), onFailure: reject,
  }));
}

export function confirmPassword(email: string, code: string, password: string) {
  const user = new CognitoUser({ Username: email.trim(), Pool: userPool(), Storage: sessionStorage });
  return new Promise<void>((resolve, reject) => user.confirmPassword(code.trim(), password, {
    onSuccess: () => resolve(), onFailure: reject,
  }));
}

let pending: Promise<CognitoUserSession | null> | undefined;
export function getSession(): Promise<CognitoUserSession | null> {
  if (pending) return pending;
  const user = getCurrentUser();
  if (!user) return Promise.resolve(null);
  // The SDK refreshes expired sessions. Concurrent API calls share the same refresh.
  pending = new Promise<CognitoUserSession | null>((resolve, reject) => {
    user.getSession((error: Error | null, session: CognitoUserSession | null) => {
      if (error) { reject(error); return; }
      if (session && session.getIdToken().getExpiration() <= Date.now() / 1000 + 60) {
        user.refreshSession(session.getRefreshToken(), (failure, refreshed) => {
          if (failure) reject(failure);
          else resolve(refreshed);
        });
      } else resolve(session);
    });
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
  } finally {
    for (const key of Object.keys(sessionStorage)) {
      if (key.startsWith('CognitoIdentityServiceProvider.' + clientId + '.') ||
          /^invoice-ledger:(session|verifier|state):/.test(key)) sessionStorage.removeItem(key);
    }
  }
}
