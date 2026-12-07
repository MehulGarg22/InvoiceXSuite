import { useTimedMessage } from './invoices/useTimedMessage';
import { LoadingScreen } from './invoices/LoadingScreen';
import { useState, type FormEvent } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from './loginAuth/authContext';
import { signUp, confirmSignUp, resendSignUpCode, type Challenge } from './loginAuth/auth';
import { Notice } from './invoices/Controls';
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
  const [registration, setRegistration] = useState<'details' | 'verify' | null>(null);
  const [registrationEmail, setRegistrationEmail] = useState('');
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
      } else if (registration === 'details') {
        if (value('password') !== value('confirm')) throw new Error('The passwords must match.');
        const email = value('email').trim();
        const result = await signUp(email, value('password'), value('fullName'));
        setRegistrationEmail(email);
        if (result.userConfirmed) { setRegistration(null); setNotice('Account created. Sign in with your email and password.'); }
        else { setRegistration('verify'); setNotice('Check your email for a verification code.'); }
      } else if (registration === 'verify') {
        await confirmSignUp(registrationEmail, value('code'));
        setRegistration(null); setNotice('Email verified. Sign in to open your workspace.');
      } else if (!challenge) setChallenge(await auth.signIn(value('email'), value('password')));
      else if (challenge.kind === 'password') {
        if (value('password') !== value('confirm')) throw new Error('The new passwords must match.');
        const fields = Object.fromEntries(challenge.fields.map(name => [name, value('attribute-' + name)]));
        setChallenge(await auth.completeNewPassword(challenge, value('password'), fields));
      } else setChallenge(await auth.completeMfa(challenge, value('code')));
    } catch (e) {
      if (!development && e instanceof Error && e.name === 'UserNotConfirmedException') {
        setRegistrationEmail(value('email').trim()); setRegistration('verify'); setChallenge(null); setNotice('Verify your email to finish setting up your account.');
      } else setFailure(errorText(e));
    }
    finally { setBusy(false); }
  }

  if (auth.isLoading) return <LoadingScreen />;
  if (development && auth.error) return <Screen title="Local API unavailable"><p role="alert">{auth.error}</p></Screen>;
  if (!development && registration) return <Screen title={registration === 'details' ? 'Create your account' : 'Verify your email'}>
    <form key={registration} onSubmit={submit} className="login-form">
      {registration === 'details' ? <>
        <label>Email<input name="email" type="email" autoComplete="username" required defaultValue={registrationEmail} /></label>
        <label>Full name (optional)<input name="fullName" autoComplete="name" maxLength={150} /></label>
        <label>Password<input name="password" type="password" autoComplete="new-password" required /></label>
        <label>Confirm password<input name="confirm" type="password" autoComplete="new-password" required /></label>
      </> : <>
        <p>Enter the code sent to <strong className="account-email">{registrationEmail}</strong>.</p>
        <label>Verification code<input name="code" inputMode="numeric" autoComplete="one-time-code" required /></label>
      </>}
      <Notice message={notice} onDismiss={() => setNotice('')} /><Notice kind="error" message={failure} onDismiss={() => setFailure('')} />
      <button className="primary" disabled={busy}>{busy ? 'Please wait…' : registration === 'details' ? 'Create account' : 'Verify email'}</button>
      {registration === 'verify' && <button type="button" disabled={busy} onClick={() => {
        setBusy(true); setFailure('');
        void resendSignUpCode(registrationEmail).then(() => setNotice('A new verification code has been sent.'))
          .catch(error => setFailure(errorText(error))).finally(() => setBusy(false));
      }}>Resend code</button>}
      <button type="button" disabled={busy} onClick={() => { setRegistration(null); setFailure(''); setNotice(''); }}>Back to sign in</button>
    </form>
  </Screen>;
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
      {!challenge && <label className="field">Email<input name="email" type="email" autoComplete="username" required defaultValue={registrationEmail} /></label>}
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
      {!development && !challenge && <button type="button" disabled={busy} onClick={() => { setRegistration('details'); setFailure(''); setNotice(''); }}>Create account</button>}
      {!challenge && <button type="button" disabled={busy} onClick={() => { setRecovery('request'); setFailure(''); }}>Forgot password?</button>}
      {challenge && <button type="button" disabled={busy} onClick={() => { setChallenge(null); setFailure(''); }}>Back to sign in</button>}
    </form>
  </Screen>;
}
