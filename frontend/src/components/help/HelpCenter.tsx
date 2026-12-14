import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowLeft, ArrowRight, BookOpen, Compass, RotateCcw, Search, X } from 'lucide-react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Dialog, Tabs } from '../invoices/Controls';
import { areaFor, areaNames, findHelp, paths, topics, tourFor, type GuideEntry, type Topic } from './guide';
import { useHelpClearance, useSpotlight } from './spotlight';

const tabs = [{ value: 'walkthrough', label: 'Walkthroughs' }, { value: 'answers', label: 'Find help' }] as const;
type Run = { steps: GuideEntry[]; index: number; overview: boolean };
type Preference = 'dismissed' | 'complete';

function readPreference(owner: string) {
  try { return localStorage.getItem('nyaydesk:walkthrough:' + owner); } catch { return null; }
}
function writePreference(owner: string, value: Preference) {
  try { localStorage.setItem('nyaydesk:walkthrough:' + owner, value); } catch { /* Browser storage is optional. */ }
}

export function HelpCenter({ owner, open, close }: { owner: string; open: boolean; close: () => void }) {
  const location = useLocation();
  const navigate = useNavigate();
  const area = areaFor(location.pathname);
  useHelpClearance(open);
  const [tab, setTab] = useState<(typeof tabs)[number]['value']>('walkthrough');
  const [query, setQuery] = useState('');
  const [topic, setTopic] = useState<Topic>();
  const [answer, setAnswer] = useState<string>();
  const [run, setRun] = useState<Run>();
  const [welcoming, setWelcoming] = useState(() => !readPreference(owner));
  const lastBill = useRef<string | undefined>(undefined);
  const previousFocus = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (area === 'editor') lastBill.current = location.pathname;
  }, [area, location.pathname]);

  const results = useMemo(() => findHelp(query, area, topic), [query, area, topic]);
  const selected = results.entries.find(item => item.id === answer) ?? results.entries[0];
  const step = run?.steps[run.index];
  const currentPage = step?.area === area || step?.area === 'workspace';

  function dismissWelcome() {
    setWelcoming(false);
    if (!readPreference(owner)) writePreference(owner, 'dismissed');
  }
  function show(step: GuideEntry) {
    if (step.area === 'workspace' || step.area === area) return;
    const firstBill = document.querySelector<HTMLAnchorElement>('.document-heading a')?.getAttribute('href');
    const next = step.area === 'editor' ? lastBill.current ?? firstBill : paths[step.area];
    if (next) navigate(next);
    else if (area !== 'bills') navigate(paths.bills);
  }
  function start(steps: GuideEntry[], overview = false) {
    if (!steps.length) return;
    const trigger = document.querySelector<HTMLElement>('.guide-desktop-trigger') ??
      document.querySelector<HTMLElement>('.navigation-toggle');
    previousFocus.current = trigger;
    dismissWelcome();
    close();
    setRun({ steps, index: 0, overview });
    show(steps[0]);
  }
  function move(index: number) {
    if (!run || !run.steps[index]) return;
    setRun({ ...run, index });
    show(run.steps[index]);
  }
  function stop(completed = false) {
    if (completed && run?.overview) writePreference(owner, 'complete');
    setRun(undefined);
    const target = previousFocus.current;
    window.requestAnimationFrame(() => {
      if (target?.isConnected && target.getClientRects().length) target.focus();
      else document.querySelector<HTMLElement>('.navigation-toggle')?.focus();
    });
  }

  return <>
    {open && <Dialog title="Help & walkthrough" className="guide-hub" close={close}>
      <Tabs label="Help sections" items={tabs} value={tab} select={setTab} scope="help-hub" />
      <div className="guide-hub-panel" id={'help-hub-panel-' + tab} role="tabpanel" aria-labelledby={'help-hub-tab-' + tab}>
        {tab === 'walkthrough' ? <div className="guide-choices">
          <section>
            <Compass size={22} aria-hidden="true" />
            <h3>Portal overview</h3>
            <p>Follow the main steps across bills, petitions, recoveries, client reports and workspace settings.</p>
            <button type="button" className="primary" onClick={() => start(tourFor(), true)}>Start portal tour</button>
          </section>
          <section>
            <BookOpen size={22} aria-hidden="true" />
            <h3>{areaNames[area]}</h3>
            <p>Learn the controls and day-to-day tasks on the page you have open.</p>
            <button type="button" onClick={() => start(tourFor(area))}>Guide for this page</button>
          </section>
        </div> : <>
          <div className="guide-search">
            <label><span><Search size={16} aria-hidden="true" />Ask or find help</span>
              <input type="search" value={query} placeholder="How do I restore a deleted bill?"
                onChange={event => { setQuery(event.target.value); setAnswer(undefined); }} />
            </label>
            <label>Topic<select value={topic ?? ''} onChange={event => { setTopic(event.target.value as Topic || undefined); setAnswer(undefined); }}>
              <option value="">All topics</option>{topics.map(value => <option key={value}>{value}</option>)}
            </select></label>
          </div>
          <div className="guide-answer-layout">
            <section className="guide-result-list" aria-label="Related questions">
              <h3>{query.trim() ? results.matched ? 'Matching questions' : 'Related questions' : topic ?? 'Suggested questions'}</h3>
              {!results.matched && <p>No direct match. Try a feature name or choose one of these questions.</p>}
              {results.entries.map(item => <button key={item.id} type="button" aria-pressed={selected?.id === item.id}
                onClick={() => setAnswer(item.id)}>{item.title}</button>)}
            </section>
            {selected && <article className="guide-answer" aria-live="polite">
              <h3>{selected.title}</h3>
              <p>{selected.answer}</p>
              <dl><dt>Where to find it</dt><dd>{selected.where}</dd></dl>
              <button className="primary" type="button" onClick={() => start([selected])}>Show me on screen</button>
            </article>}
          </div>
        </>}
      </div>
    </Dialog>}
    {!open && run && step && <TourPanel step={step} currentPage={currentPage} index={run.index} count={run.steps.length}
      restart={() => move(0)} back={() => move(run.index - 1)} next={() => run.index + 1 === run.steps.length ? stop(true) : move(run.index + 1)}
      close={() => stop()} />}
    {!open && !run && welcoming && <Welcome start={() => start(tourFor(), true)} close={dismissWelcome} />}
  </>;
}

function TourPanel({ step, currentPage, index, count, restart, back, next, close }: {
  step: GuideEntry; currentPage: boolean; index: number; count: number;
  restart: () => void; back: () => void; next: () => void; close: () => void;
}) {
  const panel = useRef<HTMLElement>(null);
  useSpotlight(panel, step, currentPage);
  useEffect(() => {
    const frame = window.requestAnimationFrame(() => panel.current?.focus());
    return () => window.cancelAnimationFrame(frame);
  }, []);
  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !panel.current?.hasAttribute('data-paused')) {
        event.preventDefault();
        close();
      }
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [close]);
  return createPortal(<section ref={panel} tabIndex={-1} className="guide-panel" aria-label="Guided walkthrough"
    onKeyDown={event => {
      if (event.key === 'ArrowLeft' && index > 0) { event.preventDefault(); back(); }
      if (event.key === 'ArrowRight') { event.preventDefault(); next(); }
    }}>
    <header><p aria-live="polite">Step {index + 1} of {count}</p>
      <button type="button" className="guide-icon" aria-label="Skip walkthrough" onClick={close}><X size={18} aria-hidden="true" /></button>
    </header>
    <div className="guide-step-copy" aria-live="polite">
      <h2>{step.title}</h2><p>{step.answer}</p><p className="guide-location">{step.where}</p>
      {!currentPage && step.area === 'editor' ? <p>Open an existing bill to see this step on screen.</p>
        : <p className="guide-missing-target">Use the location above if the control is not visible yet.</p>}
    </div>
    <footer>
      {count > 1 && <><button type="button" className="guide-icon" aria-label="Restart walkthrough" title="Restart walkthrough" onClick={restart}><RotateCcw size={16} aria-hidden="true" /></button>
        <button type="button" disabled={index === 0} onClick={back}><ArrowLeft size={16} aria-hidden="true" />Back</button></>}
      <button type="button" className="primary" onClick={next}>{index + 1 === count ? 'Done' : <>Next<ArrowRight size={16} aria-hidden="true" /></>}</button>
    </footer>
  </section>, document.body);
}

function Welcome({ start, close }: { start: () => void; close: () => void }) {
  return <aside className="guide-welcome" aria-label="Optional NyayDesk tour">
    <div><h2>Welcome to NyayDesk</h2><p>Take a short tour of your workspace.</p></div>
    <button type="button" onClick={start}>Start portal tour</button>
    <button type="button" className="guide-icon" aria-label="Dismiss welcome" onClick={close}><X size={18} aria-hidden="true" /></button>
  </aside>;
}
