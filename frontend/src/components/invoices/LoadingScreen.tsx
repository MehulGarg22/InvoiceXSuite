import { LoadingRegions, type PageKind } from './ContentLoading';
export function LoadingScreen({ kind = 'bills' }: { kind?: PageKind } = {}) {
  return <div className="loading-workspace">
    <aside className="loading-workspace-sidebar" aria-hidden="true">
      {Array.from({ length: 6 }, (_, index) => <span className="page-skeleton-block" key={index} />)}
    </aside>
    <main className="loading-workspace-main" id="main" tabIndex={-1}>
      <h1 className="sr-only" role="status">Opening NyayDesk…</h1>
      <p className="sr-only">Preparing your bills, petitions and recoveries.</p>
      <LoadingRegions kind={kind} />
    </main>
  </div>;
}
