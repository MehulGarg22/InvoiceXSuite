import { FileText } from 'lucide-react';
export function LoadingScreen() {
  return <div className="entry loading-entry"><main className="loading-screen" id="main" aria-busy="true">
    <span className="loading-mark" aria-hidden="true"><FileText size={30} /></span>
    <p className="loading-brand">InvoiceLedger</p><h1 role="status">Opening InvoiceLedger…</h1>
    <p className="muted">Preparing your documents and preferences.</p>
    <div className="loading-track" aria-hidden="true"><span /></div>
  </main></div>;
}
