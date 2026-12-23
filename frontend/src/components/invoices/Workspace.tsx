import {AccountProfile} from '../features/profile';
import { HelpCenter } from '../help/HelpCenter';
import {TextSizeControl} from '../features/textSize';
import {StudioProvider} from '../features/theme';
import {NavigationDrawer} from '../navbar/NavigationDrawer';
import {Footer} from '../footer/footer';
import {Disclosure,DisclosureButton,DisclosurePanel} from '@headlessui/react';
import {LinearGradient} from 'react-text-gradients';
import { NyayDeskMark } from './NyayDeskMark';
import { DefaultProfileDialog } from './DefaultProfileDialog';
import { LoadingScreen } from './LoadingScreen';
import type { PageKind } from './ContentLoading';
import { useTimedMessage } from './useTimedMessage';
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, Outlet, useLocation } from 'react-router-dom';
import { Mail, Menu, CircleHelp, Banknote, FileBarChart2, Home, FolderOpen, LogOut, Monitor, Moon, Sun, Archive, FilePenLine, ArrowUpRight, UserRound, UsersRound } from 'lucide-react';
import type { Settings, TemplateId } from '../../models/invoice';
import { development, errorText, settings } from '../../services/api';
import { useAuth } from '../loginAuth/authContext';
import { Dialog, Notice } from './Controls';

export const templateNames: Record<TemplateId, string> = {
  'advocate-expense-bill': 'Advocate expense bill', 'classic-tax': 'Classic tax invoice',
  'modern-saas': 'Modern service invoice', minimalist: 'Minimalist invoice',
  'compact-freelance': 'Compact freelance invoice', 'detailed-ledger': 'Detailed ledger',
};

export {Footer} from '../footer/footer';

export function Screen({ title, children }: { title: string; children?: ReactNode }) {
  return <div className="entry"><main className="entry-layout" id="main">
    <section className="entry-story" aria-label="About NyayDesk">
      <Link className="brand" to="/"><span className="brand-mark"><NyayDeskMark size={26} /></span>NyayDesk</Link>
      <div className="entry-intro"><p className="eyebrow">YOUR CHAMBER. IN ORDER.</p>
        <h2>Less paperwork.<br /><LinearGradient gradient={['to right','#da5b9b, #6b96f4']} fallbackColor="#3158ce">More clarity.</LinearGradient></h2>
        <p>Bills, MSME petitions and recoveries, together in one clear chamber workspace.</p>
      </div>
      <div className="entry-feature-grid">
        <div><FolderOpen size={21} /><h3>Everything in place</h3><p>Manage bills, follow petitions and keep payment histories close at hand.</p></div>
        <div><FilePenLine size={21} /><h3>Ready to share</h3><p>Create branded bills and share clear PDF reports with your clients.</p></div>
        <div><Archive size={21} /><h3>A record you can trust</h3><p>Keep revision history and manage your backups in one workspace.</p></div>
      </div>
      <p className="entry-device-note">At your desk. On your phone. Wherever work happens.</p>
    </section>
    <section className="shell entry-form"><p className="eyebrow">YOUR WORKSPACE</p><h1>{title}</h1>
      <p className="entry-form-description muted">Your chamber, ready for the next step.</p>{children}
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

const loadingLayouts: Partial<Record<string, PageKind>> = { '/cases': 'petitions', '/recoveries': 'recoveries', '/reports': 'reports' };

export function WorkspaceBootstrap({ children }: { children: ReactNode }) {
  const auth = useAuth();
  const owner = auth.owner;
  const { pathname } = useLocation();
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
  if (auth.isLoading || (owner && result?.owner !== owner)) return <LoadingScreen kind={pathname.startsWith('/invoices/') ? 'document' : loadingLayouts[pathname]} />;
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
  const isDashboard = route.pathname === '/dashboard';
  const { owner, config, setConfig } = useWorkspace();
  const [helpOpen, setHelpOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [profileFromMenu, setProfileFromMenu] = useState(false);
  const menuButton = useRef<HTMLButtonElement>(null);
  useEffect(() => { setMenuOpen(false); }, [route.key]);
  useEffect(() => {
    if (!menuOpen) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = previous; };
  }, [menuOpen]);
  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return;
    const media = window.matchMedia('(max-width: 900px)');
    const changed = () => { if (!media.matches) setMenuOpen(false); };
    media.addEventListener('change', changed);
    return () => media.removeEventListener('change', changed);
  }, []);
  useEffect(() => {
    if (profileFromMenu && !menuOpen) { setProfileOpen(true); setProfileFromMenu(false); }
  }, [profileFromMenu, menuOpen]);
  const openProfile = () => {
    if (menuOpen) { setProfileFromMenu(true); setMenuOpen(false); }
    else setProfileOpen(true);
  };
  const previousMenuOpen=useRef(false);
  useEffect(()=>{if(previousMenuOpen.current&&!menuOpen)menuButton.current?.focus();previousMenuOpen.current=menuOpen;},[menuOpen]);
  const [themeFailure, setThemeFailure] = useTimedMessage();
  const ThemeIcon = config.theme === 'dark' ? Moon : config.theme === 'light' ? Sun : Monitor;
  const appearanceControl = <>
<label className="theme-select"><ThemeIcon size={17} />
          <span className="theme-control-label">Theme</span><select aria-label="Theme" value={config.theme} onChange={event => {
            setThemeFailure('');
            void setConfig({ ...config, theme: event.target.value as Settings['theme'] }).catch(reason => setThemeFailure(errorText(reason)));
          }}><option value="system">System</option><option value="light">Light</option><option value="dark">Dark</option></select>
        </label>
        <TextSizeControl/>
  </>;
  const signOutControl = !development && <button onClick={() => void auth.signOut()}><LogOut size={16} />Sign out</button>;
  const profileControl = <button type="button" className="sidebar-profile" onClick={openProfile}><UserRound size={17} />My Default Profile</button>;
  const navigation = <>
      <Link className="brand sidebar-brand" to="/dashboard"><span className="brand-mark"><NyayDeskMark size={26} /></span>NyayDesk</Link>
      <nav aria-label="Document navigation">
        <Link to="/dashboard?status=all" aria-current={isDashboard ? 'page' : undefined}><FolderOpen size={19} />Bills &amp; Invoices</Link>
        <Link to="/cases" aria-current={route.pathname === '/cases' ? 'page' : undefined}><NyayDeskMark size={19} />MSME Petitions</Link>
        <Link to="/recoveries" aria-current={route.pathname === '/recoveries' ? 'page' : undefined}><Banknote size={19} />MSME Recovery</Link>
        <Link to="/reports" aria-current={route.pathname === '/reports' ? 'page' : undefined}><FileBarChart2 size={19} />Client Reports</Link>
        <Link to="/envelope-labels" aria-current={route.pathname === "/envelope-labels" ? "page" : undefined}><Mail size={19} />Envelope Labels</Link>
        <Link className="sidebar-clients" data-guide="clients" to="/dashboard?action=clients" aria-haspopup="dialog"><UsersRound size={19} />Saved Company Clients</Link>
      </nav>
      <div className="sidebar-bottom">
        <button type="button" className={menuOpen ? 'guide-nav-trigger' : 'guide-nav-trigger guide-desktop-trigger'}
          aria-haspopup="dialog" onClick={() => { setMenuOpen(false); setHelpOpen(true); }}>
          <CircleHelp size={18} aria-hidden="true" />Help &amp; walkthrough
        </button>
        <Link to="/dashboard?action=backup" data-guide="backups"><Archive size={18} /><span>Bill backups</span><ArrowUpRight size={15} /></Link>
        <p>Use Save in the editor to keep your latest changes.</p>
      </div>
  </>;
  return <StudioProvider preference={config.theme}><div className="workspace" data-theme={config.theme}>
    <a className="skip-link" href="#main" onClick={event => {
      const main = document.getElementById('main');
      if (main) { event.preventDefault(); main.focus(); main.scrollIntoView(); }
    }}>Skip to content</a>
    <aside className="app-sidebar" aria-label="Workspace navigation">{navigation}</aside>
    <div id="mobile-workspace-navigation" className="navigation-drawer-layer" onClick={event => {
      if (!(event.target instanceof HTMLDialogElement)) return;
      const bounds = event.target.getBoundingClientRect();
      if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) setMenuOpen(false);
    }}>
      {menuOpen && <NavigationDrawer close={() => setMenuOpen(false)}>
        <div className="navigation-drawer-links" onClick={event => {
          if (event.target instanceof Element && event.target.closest('a')) setMenuOpen(false);
        }}>{navigation}</div>
        <Disclosure as="section" className="drawer-preferences" aria-label="Chamber Settings" defaultOpen>
          <DisclosureButton className="chamber-settings-toggle"><span role="heading" aria-level={2}>Chamber Settings</span></DisclosureButton><DisclosurePanel className="stack">
          <div className="actions"><AccountProfile/><span>My account</span></div>{profileControl}{appearanceControl}{signOutControl}
          <Notice message={themeFailure} kind="error" onDismiss={() => setThemeFailure('')} />
        </DisclosurePanel></Disclosure>
      </NavigationDrawer>}
    </div>
    <div className="workspace-content">
      <header className="app-bar">
        <button ref={menuButton} type="button" className="navigation-toggle icon" aria-label="Open navigation menu"
          aria-expanded={menuOpen} aria-controls="mobile-workspace-navigation" onClick={() => setMenuOpen(open => !open)}><Menu size={21} /></button>
        <Link className="brand mobile-brand" to="/dashboard"><NyayDeskMark size={23} />NyayDesk</Link>
        <nav aria-label="Main"><Link className="home-link" to="/dashboard" aria-label="Home"><Home size={17} /><span className="home-link-label">Home</span></Link></nav>
        <div className="app-tools" role="group" aria-label="Chamber utilities"><AccountProfile onDefaultProfile={openProfile} appearance={appearanceControl}/>{signOutControl}</div>
      </header>
      {themeFailure && !menuOpen && <div className="toast-stack"><Notice floating message={themeFailure} kind="error" onDismiss={() => setThemeFailure('')} /></div>}
      <HelpCenter key={owner} owner={owner} open={helpOpen} close={() => {
        setHelpOpen(false);
        window.requestAnimationFrame(() => {
          if (document.activeElement === document.body && menuButton.current?.getClientRects().length) menuButton.current.focus();
        });
      }} />
      <Outlet />
      <Footer />
      {profileOpen && <DefaultProfileDialog owner={owner} templates={templateNames} close={() => setProfileOpen(false)} />}
    </div>
  </div></StudioProvider>;
}
