import { NyayDeskMark } from './NyayDeskMark';
export function LoadingScreen() {
  return <div className="entry loading-entry"><main className="loading-screen" id="main" aria-busy="true">
    <span className="loading-mark" aria-hidden="true"><NyayDeskMark size={34} /></span>
    <p className="loading-brand">NyayDesk</p><h1 role="status">Opening NyayDesk…</h1>
    <p className="muted">Preparing your bills, petitions and recoveries.</p>
    <div className="loading-track" aria-hidden="true"><span /></div>
  </main></div>;
}
