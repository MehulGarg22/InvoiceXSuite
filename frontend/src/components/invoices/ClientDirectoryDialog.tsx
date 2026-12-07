import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Eye, EyeOff, LockKeyhole } from 'lucide-react';
import { verifyCurrentPassword } from '../loginAuth/auth';
import { Dialog, Notice } from './Controls';

export function ClientDirectoryDialog({ owner, close, children }: { owner: string; close: () => void; children: ReactNode }) {
  const [unlocked, setUnlocked] = useState(false), [asking, setAsking] = useState(false);
  const [password, setPassword] = useState(''), [busy, setBusy] = useState(false), [failure, setFailure] = useState('');
  const attempt = useRef(0), input = useRef<HTMLInputElement>(null), eye = useRef<HTMLButtonElement>(null);
  useEffect(() => () => { attempt.current++; }, []);
  useEffect(() => { if (asking && !busy) input.current?.focus(); }, [asking, busy]);
  function cancel() { attempt.current++; setPassword(''); setFailure(''); setBusy(false); setAsking(false); eye.current?.focus(); }
  return <Dialog title="Saved Company Clients" close={close} className="client-access-dialog" headerActions={
    <button ref={eye} type="button" className="icon" aria-label={unlocked ? 'Hide client list' : 'Show client list'} aria-expanded={unlocked || asking}
      onClick={() => { if (unlocked) { setUnlocked(false); cancel(); } else if (asking) cancel(); else setAsking(true); }}>
      {unlocked ? <EyeOff size={19} aria-hidden="true" /> : <Eye size={19} aria-hidden="true" />}
    </button>
  }>
    {unlocked ? children : <div className="stack client-access-locked">
      <div className="client-access-message"><LockKeyhole size={24} aria-hidden="true" /><h3>Your client list is hidden</h3><p className="muted">Use the eye button above and confirm your sign-in password to view saved clients. Closing this window hides the list again.</p></div>
      {asking && <form className="stack" aria-label="Unlock saved clients" onSubmit={event => {
        event.preventDefault(); if (busy || !password) return;
        const request = ++attempt.current; setBusy(true); setFailure('');
        const entered = password; setPassword('');
        void verifyCurrentPassword(entered, owner).then(() => {
          if (request !== attempt.current) return;
          setUnlocked(true); setAsking(false); eye.current?.focus();
        }).catch(error => {
          if (request !== attempt.current) return;
          setFailure(error?.name === 'NotAuthorizedException' ? 'That password could not be verified. Try your current sign-in password.' : error?.name === 'TooManyRequestsException' ? 'Too many attempts. Wait a moment before trying again.' : error instanceof Error ? error.message : 'Could not verify your password. Please try again.');
          input.current?.focus();
        }).finally(() => { if (request === attempt.current) setBusy(false); });
      }}>
        <label>Sign-in password<input ref={input} type="password" autoComplete="current-password" required value={password} disabled={busy} onChange={event => setPassword(event.target.value)} /></label>
        <Notice kind="error" message={failure} onDismiss={() => setFailure('')} />
        <div className="actions dialog-actions"><button type="button" onClick={cancel}>Cancel</button><button type="submit" className="primary" disabled={busy || !password}>{busy ? 'Checking password…' : 'Show client list'}</button></div>
      </form>}
    </div>}
  </Dialog>;
}
