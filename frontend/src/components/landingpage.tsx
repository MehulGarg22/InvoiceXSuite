import { useTimedMessage } from './invoices/useTimedMessage';
import { LoadingScreen } from './invoices/LoadingScreen';
import { useState, type FormEvent } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from './loginAuth/authContext';
import type { Challenge } from './loginAuth/auth';
import { Screen } from './invoices/Workspace';
import { development, errorText } from '../services/api';

export default function LandingPage() {
  const auth = useAuth();
  const location = useLocation();
  const [challenge, setChallenge] = useState<Challenge | null>(null);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useTimedMessage();
  const [recovery, setRecovery] = useState<'request' | 'confirm' | null>(null);
  const [resetEmail, setResetEmail] = useState('');
  const [notice, setNotice] = useTimedMessage();
  const destination = location.state?.from;
  if (auth.owner) return <Navigate replace to={typeof destination === 'string' && /^\/invoices\/[\w-]+$/.test(destination) ? destination : '/dashboard'} />;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const value = (key: string) => String(form.get(key) ?? '');
    setBusy(true); setFailure('');
    try {
      if (recovery === 'request') {
        const email = value('email');
        await auth.forgotPassword(email);
        setResetEmail(email);
        setRecovery('confirm');
      } else if (recovery === 'confirm') {
        if (value('password') !== value('confirm')) throw new Error('The new passwords must match.');
        await auth.confirmPassword(resetEmail, value('code'), value('password'));
        setRecovery(null);
        setNotice('Password updated. Sign in with your new password.');
      } else if (!challenge) setChallenge(await auth.signIn(value('email'), value('password')));
      else if (challenge.kind === 'password') {
        if (value('password') !== value('confirm')) throw new Error('The new passwords must match.');
        const fields = Object.fromEntries(challenge.fields.map(name => [name, value('attribute-' + name)]));
        setChallenge(await auth.completeNewPassword(challenge, value('password'), fields));
      } else setChallenge(await auth.completeMfa(challenge, value('code')));
    } catch (e) { setFailure(errorText(e)); }
    finally { setBusy(false); }
  }

  if (auth.isLoading) return <LoadingScreen />;
  if (development && auth.error) return <Screen title="Local API unavailable"><p role="alert">{auth.error}</p></Screen>;
  if (recovery) return <Screen title="Reset your password">
    <form key={recovery} onSubmit={submit} className="login-form">
      {recovery === 'request'
        ? <label>Email<input name="email" type="email" autoComplete="username" required /></label>
        : <>
          <p>Enter the verification code and choose a new password.</p>
          <label>Verification code<input name="code" inputMode="numeric" autoComplete="one-time-code" required /></label>
          <label>New password<input name="password" type="password" autoComplete="new-password" required /></label>
          <label>Confirm new password<input name="confirm" type="password" autoComplete="new-password" required /></label>
        </>}
      {failure && <p role="alert">{failure}</p>}
      <button className="primary" disabled={busy}>{recovery === 'request' ? 'Send code' : 'Update password'}</button>
      <button type="button" disabled={busy} onClick={() => { setRecovery(null); setFailure(''); }}>Back to sign in</button>
    </form>
  </Screen>;
  const title = !challenge ? 'Sign in to your workspace' : challenge.kind === 'password' ? 'Set your new password' : 'Verify your sign-in';
  return <Screen title={title}>
    <form key={challenge?.kind || 'login'} onSubmit={submit} className="login-form">
      {!challenge && <label className="field">Email<input name="email" type="email" autoComplete="username" required /></label>}
      {(!challenge || challenge.kind === 'password') && <label className="field">{challenge ? 'New password' : 'Password'}
        <input name="password" type="password" autoComplete={challenge ? 'new-password' : 'current-password'} required /></label>}
      {challenge?.kind === 'password' && <>
        <label className="field">Confirm new password<input name="confirm" type="password" autoComplete="new-password" required /></label>
        {challenge.fields.map(name => <label className="field" key={name}>{name}<input name={'attribute-' + name} required /></label>)}
      </>}
      {challenge && challenge.kind !== 'password' && <label className="field">
        {challenge.kind === 'SMS_MFA' ? 'Text message code' : 'Authenticator code'}
        <input name="code" autoComplete="one-time-code" inputMode="numeric" required /></label>}
      {notice && <p className="notice" role="status">{notice}</p>}
      {(failure || auth.error) && <p className="notice error" role="alert">{failure || auth.error}</p>}
      <button className="primary" disabled={busy}>{busy ? 'Please wait…' : challenge ? 'Continue' : 'Sign in'}</button>
      {!challenge && <button type="button" disabled={busy} onClick={() => { setRecovery('request'); setFailure(''); }}>Forgot password?</button>}
      {challenge && <button type="button" disabled={busy} onClick={() => { setChallenge(null); setFailure(''); }}>Back to sign in</button>}
    </form>
  </Screen>;
}
