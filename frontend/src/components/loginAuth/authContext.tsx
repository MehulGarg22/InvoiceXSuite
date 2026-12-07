import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import type { CognitoUser } from 'amazon-cognito-identity-js';
import { api, development, errorText } from '../../services/api';
import * as auth from './auth';

type Auth = {
  owner: string | null; user: CognitoUser | null; isLoading: boolean; error: string;
  signIn: typeof auth.signIn; forgotPassword: typeof auth.forgotPassword; confirmPassword: typeof auth.confirmPassword; completeNewPassword: typeof auth.completeNewPassword;
  completeMfa: typeof auth.completeMfa; signOut: () => Promise<void>; reauthenticate: () => void;
};
const AuthContext = createContext<Auth | undefined>(undefined);
export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error('InvoiceLedger authentication is unavailable.');
  return context;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [owner, setOwner] = useState<string | null>(null);
  const [user, setUser] = useState<CognitoUser | null>(null);
  const [isLoading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    async function restore() {
      if (!development && !await auth.getSession()) return;
      const { owner } = await api<{ owner: string }>('/session');
      if (active) { setOwner(owner); setUser(development ? null : auth.getCurrentUser()); }
    }
    void restore().catch(e => { if (active) setError(errorText(e)); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  function reauthenticate() {
    setOwner(null); setUser(null); setError('Your session expired. Sign in again.');
  }
  useEffect(() => {
    if (development || !owner) return;
    let active = true, checking = false;
    const check = () => {
      if (!active) return;
      const expiresAt = auth.getSessionExpiresAt();
      if (expiresAt !== null && Date.now() >= expiresAt) {
        reauthenticate();
        void auth.getSession().catch(() => undefined);
        return;
      }
      if (checking) return;
      checking = true;
      void auth.getSession().then(session => {
        if (active && !session) reauthenticate();
      }).catch(e => {
        // A temporary offline/network error must not discard the user's session.
        if (active && (e?.name === 'NotAuthorizedException' || e?.name === 'UserNotFoundException')) reauthenticate();
      }).finally(() => { checking = false; });
    };
    const visible = () => { if (document.visibilityState === 'visible') check(); };
    const stored = (event: StorageEvent) => {
      if (event.key === auth.sessionDeadlineKey || event.key === null) check();
    };
    const timer = window.setInterval(check, 60_000);
    const deadline = auth.getSessionExpiresAt();
    const expiry = typeof deadline === 'number' && Number.isFinite(deadline) ? window.setTimeout(check, Math.max(0, deadline - Date.now())) : undefined;
    document.addEventListener('visibilitychange', visible);
    window.addEventListener('focus', check); window.addEventListener('online', check); window.addEventListener('storage', stored);
    return () => {
      active = false; window.clearInterval(timer); window.clearTimeout(expiry);
      document.removeEventListener('visibilitychange', visible);
      window.removeEventListener('focus', check); window.removeEventListener('online', check); window.removeEventListener('storage', stored);
    };
  }, [owner]);

  async function finish(result: Promise<auth.Challenge | null>) {
    setError('');
    const challenge = await result;
    if (!challenge) {
      const session = await api<{ owner: string }>('/session');
      setUser(auth.getCurrentUser()); setOwner(session.owner);
    }
    return challenge;
  }
  return <AuthContext.Provider value={{
    owner, user, isLoading, error, reauthenticate,
    signIn: (email, password) => finish(auth.signIn(email, password)),
    forgotPassword: auth.forgotPassword, confirmPassword: auth.confirmPassword,
    completeNewPassword: (challenge, password, values) => finish(auth.completeNewPassword(challenge, password, values)),
    completeMfa: (challenge, code) => finish(auth.completeMfa(challenge, code)),
    signOut: async () => {
      setOwner(null); setUser(null); setLoading(true);
      try { await auth.signOut(owner ?? undefined); }
      catch (e) { setError(errorText(e)); }
      finally { setLoading(false); }
    },
  }}>{children}</AuthContext.Provider>;
}
