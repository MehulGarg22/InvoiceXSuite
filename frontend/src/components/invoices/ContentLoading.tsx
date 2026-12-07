import { Banknote, FileText, Scale, FileBarChart2 } from 'lucide-react';

const content = {
  reports: { title: 'Preparing your client report', detail: 'Getting your report records ready.', refresh: 'Getting report records ready', Icon: FileBarChart2 },
  bills: { title: 'Preparing your bills', detail: 'Your saved bills and invoices will appear here.', refresh: 'Updating your bills', Icon: FileText },
  document: { title: 'Preparing your document', detail: 'Getting your details and preview ready.', refresh: 'Updating your document', Icon: FileText },
  petitions: { title: 'Preparing your petition register', detail: 'Getting your clients and case details ready.', refresh: 'Updating your petition register', Icon: Scale },
  recoveries: { title: 'Preparing your recovery register', detail: 'Getting your payments and balances ready.', refresh: 'Updating your recovery register', Icon: Banknote },
};

export function ContentLoading({ kind, compact = false }: { kind: keyof typeof content; compact?: boolean }) {
  const { title, detail, refresh, Icon } = content[kind];
  if (compact) return <div className="content-loading-inline" role="status" aria-live="polite"><span className="content-loading-spinner" aria-hidden="true" /><span>{refresh}</span></div>;
  return <div className="content-loading" role="status" aria-live="polite" aria-atomic="true">
    <div className="content-loading-heading"><span className="content-loading-icon" aria-hidden="true"><Icon size={23} /></span><div><h2>{title}</h2><p>{detail}</p></div><span className="content-loading-spinner" aria-hidden="true" /></div>
    <div className="content-loading-preview" aria-hidden="true">{[0, 1, 2].map(index => <div className="content-loading-placeholder" key={index}><span /><span /><span /><div><span /><span /></div></div>)}</div>
  </div>;
}
