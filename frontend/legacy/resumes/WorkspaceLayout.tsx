import { type ReactNode } from 'react';
import { FileText, LogOut, Sun, Moon } from 'lucide-react';
import { development, errorText } from '../../services/api';
import { useAuth } from '../loginAuth/authContext';
import type { Resume, Settings } from '../../models/resume';

export type AppData = {
  owner: string; resumes: Resume[]; reload: () => Promise<void>; settings: Settings;
  updateSettings: (settings: Settings) => Promise<void>;
};
function Brand() {
  return <div className="brand"><span className="brand-mark"><FileText strokeWidth={2.4} /></span>
    <span><strong>Dynamic Document Generation</strong><small>Resume builder</small></span></div>;
}
export function Header({ data }: { data?: AppData }) {
  const { signOut } = useAuth();
  return <header className="site-header"><div className="site-inner">
    <Brand />
    {data && <div className="site-nav">
      <button className="icon" title="Toggle appearance" aria-label="Toggle appearance"
        onClick={() => void data.updateSettings({ ...data.settings, theme: data.settings.theme === 'dark' ? 'light' : 'dark' }).catch(error => alert(errorText(error)))}>
        {data.settings.theme === 'dark' ? <Sun /> : <Moon />}
      </button>
      {!development && <button className="quiet" onClick={() => {
        if (confirm('Sign out and clear any local draft recovery copies from this browser?')) void signOut();
      }}><LogOut /> <span>Sign out</span></button>}
    </div>}
  </div></header>;
}
export function Screen({ title, children }: { title: string; children?: ReactNode }) {
  return <><Header /><main className="screen"><div className="screen-card"><h1>{title}</h1>{children}</div></main></>;
}
