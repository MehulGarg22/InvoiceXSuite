import { DefaultProfileDialog } from './DefaultProfileDialog';
import { LoadingScreen } from './LoadingScreen';
import { useTimedMessage } from './useTimedMessage';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { Link, Outlet, useLocation } from 'react-router-dom';
import { FileText, FolderOpen, LogOut, Monitor, Moon, Sun, Archive, FilePenLine, Plus, ArrowUpRight, UserRound } from 'lucide-react';
import type { Settings, TemplateId } from '../../models/invoice';
import { development, errorText, settings } from '../../services/api';
import { useAuth } from '../loginAuth/authContext';
import { Notice } from './Controls';

export const templateNames: Record<TemplateId, string> = {
  'advocate-expense-bill': 'Advocate expense bill', 'classic-tax': 'Classic tax invoice',
  'modern-saas': 'Modern service invoice', minimalist: 'Minimalist invoice',
  'compact-freelance': 'Compact freelance invoice', 'detailed-ledger': 'Detailed ledger',
};

export function Footer() {
  return <footer className="site-footer">
    <span>InvoiceLedger</span><a href={(process.env.PUBLIC_URL || '') + '/invoice-ledger-third-party-notices.txt'}>Third-party notices</a>
  </footer>;
}

export function Screen({ title, children }: { title: string; children?: ReactNode }) {
  return <div className="entry"><main className="entry-layout" id="main">
    <section className="entry-story" aria-label="About InvoiceLedger">
      <Link className="brand" to="/"><span className="brand-mark"><FileText size={23} /></span>InvoiceLedger</Link>
      <div className="entry-intro"><p className="eyebrow">INVOICES. EXPENSES. IN ORDER.</p>
        <h2>Less paperwork.<br />More clarity.</h2>
        <p>A focused workspace for your invoices and expense bills, from the first draft to the final payment.</p>
      </div>
      <div className="entry-feature-grid">
        <div><FolderOpen size={21} /><h3>Everything in place</h3><p>Find documents, track their status, and pick up where you left off.</p></div>
        <div><FilePenLine size={21} /><h3>Ready to share</h3><p>Create branded documents and export polished PDFs.</p></div>
        <div><Archive size={21} /><h3>A record you can trust</h3><p>Keep revision history and manage your backups in one workspace.</p></div>
      </div>
      <p className="entry-device-note">At your desk. On your phone. Wherever work happens.</p>
    </section>
    <section className="shell entry-form"><p className="eyebrow">YOUR WORKSPACE</p><h1>{title}</h1>
      <p className="entry-form-description muted">Your documents, ready for the next step.</p>{children}
    </section>
  </main><Footer /></div>;
}

type WorkspaceState = { owner: string; config: Settings; setConfig: (value: Settings) => Promise<void>; refreshConfig: () => Promise<void> };
const WorkspaceContext = createContext<WorkspaceState | undefined>(undefined);
export function useWorkspace() {
  const context = useContext(WorkspaceContext);
  if (!context) throw new Error('InvoiceLedger workspace is unavailable.');
  return context;
}

export function WorkspaceBootstrap({ children }: { children: ReactNode }) {
  const auth = useAuth();
  const owner = auth.owner;
  const [result, setResult] = useState<{ owner: string; value: Settings }>();
  const [failure, setFailure] = useState('');
  useEffect(() => {
    if (!owner) { setResult(undefined); setFailure(''); return; }
    let active = true;
    setFailure('');
    settings.get().then(value => { if (active) setResult({ owner, value }); })
      .catch(error => { if (active) setFailure(errorText(error)); });
    return () => { active = false; };
  }, [owner]);
  if (owner && failure) return <Screen title="Workspace unavailable"><p role="alert">{failure}</p><button onClick={() => location.reload()}>Retry</button></Screen>;
  if (auth.isLoading || (owner && result?.owner !== owner)) return <LoadingScreen />;
  if (!owner || !result) return <>{children}</>;
  const config = result.value;
  const setConfig = async (value: Settings) => {
    try { setResult({ owner, value: await settings.update(value) }); }
    catch (error) {
      if (error instanceof Error && 'status' in error && error.status === 409) {
        setResult({ owner, value: await settings.get() });
      }
      throw error;
    }
  };
  return <WorkspaceContext.Provider value={{ owner, config, setConfig,
    refreshConfig: async () => setResult({ owner, value: await settings.get() }) }}>{children}</WorkspaceContext.Provider>;
}

export function Workspace() {
  const auth = useAuth();
  const route = useLocation();
  const currentStatus = new URLSearchParams(route.search).get('status');
  const { owner, config, setConfig } = useWorkspace();
  const [profileOpen, setProfileOpen] = useState(false);
  const [themeFailure, setThemeFailure] = useTimedMessage();
  const ThemeIcon = config.theme === 'dark' ? Moon : config.theme === 'light' ? Sun : Monitor;
  return <div className="workspace" data-theme={config.theme}>
    <a className="skip-link" href="#main" onClick={event => {
      const main = document.getElementById('main');
      if (main) { event.preventDefault(); main.focus(); main.scrollIntoView(); }
    }}>Skip to content</a>
    <aside className="app-sidebar" aria-label="Workspace navigation">
      <Link className="brand sidebar-brand" to="/dashboard"><span className="brand-mark"><FileText size={23} /></span>InvoiceLedger</Link>
      <Link className="sidebar-create" to="/dashboard?action=new"><Plus size={18} />Create a document</Link>
      <nav aria-label="Document navigation">
        <Link to="/dashboard?status=all" aria-current={!currentStatus || currentStatus === 'active' || currentStatus === 'all' ? 'page' : undefined}><FolderOpen size={19} />All documents</Link>
        <Link to="/dashboard?status=draft" aria-current={currentStatus === 'draft' ? 'page' : undefined}><FilePenLine size={19} />Drafts</Link>
        <Link to="/dashboard?status=archived" aria-current={currentStatus === 'archived' ? 'page' : undefined}><Archive size={19} />Archived</Link>
      </nav>
      <button type="button" className="sidebar-profile" onClick={() => setProfileOpen(true)}><UserRound size={19} />My Default Profile</button>
      <div className="sidebar-bottom">
        <Link to="/dashboard?action=backup"><Archive size={18} /><span>Backup &amp; restore</span><ArrowUpRight size={15} /></Link>
        <p>Use Save in the editor to keep your latest changes.</p>
      </div>
    </aside>
    <div className="workspace-content">
      <header className="app-bar">
        <Link className="brand mobile-brand" to="/dashboard"><FileText size={20} />InvoiceLedger</Link>
        <nav aria-label="Main"><Link to="/dashboard"><FolderOpen size={16} />Documents</Link></nav>
        <div className="app-tools"><button type="button" className="mobile-profile" onClick={() => setProfileOpen(true)}><UserRound size={17} />My Default Profile</button><label className="theme-select"><ThemeIcon size={17} />
          <span className="sr-only">Theme</span><select aria-label="Theme" value={config.theme} onChange={event => {
            setThemeFailure('');
            void setConfig({ ...config, theme: event.target.value as Settings['theme'] }).catch(reason => setThemeFailure(errorText(reason)));
          }}><option value="system">System</option><option value="light">Light</option><option value="dark">Dark</option></select>
        </label>
        {!development && <button onClick={() => void auth.signOut()}><LogOut size={16} />Sign out</button>}</div>
      </header>
      {themeFailure && <div className="toast-stack"><Notice floating message={themeFailure} kind="error" onDismiss={() => setThemeFailure('')} /></div>}
      <Outlet />
      <Footer />
      {profileOpen && <DefaultProfileDialog owner={owner} templates={templateNames} close={() => setProfileOpen(false)} />}
    </div>
  </div>;
}
