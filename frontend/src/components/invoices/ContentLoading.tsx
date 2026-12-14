import { ModernSkeleton } from '../ModernSkeleton';

const titles = {
  reports: 'Preparing your client report',
  bills: 'Preparing your bills',
  document: 'Preparing your document',
  petitions: 'Preparing your petition register',
  recoveries: 'Preparing your recovery register',
};

const refreshLabels = {
  bills: 'Updating your bills',
  petitions: 'Updating your petition register',
  recoveries: 'Updating your recovery register',
};

export function RefreshLoading({ kind }: { kind: keyof typeof refreshLabels }) {
  return <div className="content-loading-inline" role="status">
    <span className="content-loading-spinner" aria-hidden="true" /><span>{refreshLabels[kind]}</span>
  </div>;
}

export type PageKind = keyof typeof titles;

export function SectionLoading({ label, rows = 4 }: { label: string; rows?: number }) {
  return <div className="section-skeleton">
    <p role="status">{label}</p>
    <ModernSkeleton rows={rows} />
  </div>;
}

function Placeholders({ count, className = '' }: { count: number; className?: string }) {
  return <div className={className}>{Array.from({ length: count }, (_, index) =>
    <span className="page-skeleton-block" key={index} />)}</div>;
}

export function LoadingRegions({ kind }: { kind: PageKind }) {
  const split = kind === 'document' || kind === 'reports';
  return <div className="page-skeleton-regions" data-layout={kind} aria-hidden="true">
    <Placeholders count={3} className="page-skeleton-heading" />
    {kind === 'bills' && <Placeholders count={4} className="page-skeleton-overview" />}
    {split ? <div className="page-skeleton-split">
      <div className="page-skeleton-panel"><Placeholders count={6} className="page-skeleton-fields" /></div>
      <div className="page-skeleton-panel page-skeleton-preview">
        <Placeholders count={4} className="page-skeleton-paper" />
      </div>
    </div> : <>
      <div className="page-skeleton-panel page-skeleton-filters">
        <Placeholders count={1} /><Placeholders count={4} className="page-skeleton-fields" />
      </div>
      <div className="page-skeleton-panel page-skeleton-register">
        <Placeholders count={5} className="page-skeleton-records" />
      </div>
    </>}
  </div>;
}

export function PageLoading({ kind }: { kind: PageKind }) {
  return <main className="page page-skeleton" id="main" tabIndex={-1}>
    <div className="sr-only" role="status"><h2>{titles[kind]}</h2></div>
    <LoadingRegions kind={kind} />
  </main>;
}
