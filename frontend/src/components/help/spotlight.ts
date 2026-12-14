import { useEffect, type RefObject } from 'react';
import type { GuideEntry } from './guide';

function visible(selector: string) {
  return [...document.querySelectorAll<HTMLElement>(selector)].find(element =>
    element.getClientRects().length > 0 && getComputedStyle(element).visibility === 'visible');
}

function bottomLimit() {
  const height = window.innerHeight;
  const rail = visible('.floating-editor-actions,.floating-register-actions')?.getBoundingClientRect();
  const badge = visible('#nl-badge-frame')?.getBoundingClientRect();
  return Math.min(height - 12, rail ? rail.top - 10 : height, badge ? badge.top - 10 : height);
}

export function useHelpClearance(open: boolean) {
  useEffect(() => {
    if (!open) return;
    const dialog = document.querySelector<HTMLElement>('.guide-hub.dialog');
    if (!dialog) return;
    function update() {
      dialog?.style.setProperty('--guide-clearance', (window.innerHeight - bottomLimit()) + 'px');
    }
    const sizes = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(update);
    function observe() {
      document.querySelectorAll('.floating-editor-actions,.floating-register-actions,#nl-badge-frame')
        .forEach(element => sizes?.observe(element));
      update();
    }
    const observer = new MutationObserver(observe);
    observer.observe(document.body, { childList: true, subtree: true });
    window.addEventListener('resize', update);
    observe();
    return () => {
      observer.disconnect();
      sizes?.disconnect();
      window.removeEventListener('resize', update);
    };
  }, [open]);
}

function reveal(step: GuideEntry, activate: boolean) {
  if (activate && step.area === 'editor' && (step.tab || step.id === 'preview')) {
    const pane = visible('#workspace-pane-tab-' + (step.id === 'preview' ? 'preview' : 'editor'));
    if (pane && pane.getAttribute('aria-selected') === 'false') pane.click();
    const tab = step.tab && visible('#document-tab-' + step.tab);
    if (tab && tab.getAttribute('aria-selected') === 'false') tab.click();
  }
  const target = visible(step.target) ?? (step.area === 'workspace' ? visible('.navigation-toggle') : undefined);
  if (activate && step.expand && target instanceof HTMLDetailsElement && !target.open) target.open = true;
  return target;
}

export function useSpotlight(panelRef: RefObject<HTMLElement | null>, step: GuideEntry | undefined, currentPage: boolean) {
  useEffect(() => {
    const panel = panelRef.current;
    if (!panel) return;
    let frame = 0, target: HTMLElement | undefined, revealed = false;
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    function layout() {
      if (!panel) return;
      const modal = visible('dialog[open], [aria-modal="true"]');
      panel.toggleAttribute('data-paused', !!modal);
      const ready = step?.area !== 'editor' || !!document.querySelector('main.editor');
      const next = !modal && step && currentPage && ready ? reveal(step, !revealed) : undefined;
      if (next) revealed = true;
      panel.toggleAttribute('data-target-missing', !!step && !next);
      if (next !== target) {
        target?.removeAttribute('data-guide-highlight');
        target = next;
        target?.setAttribute('data-guide-highlight', '');
        if (target && !target.closest('.app-sidebar,.app-bar,.floating-editor-actions,.floating-register-actions')) {
          target.scrollIntoView?.({ block: 'center', inline: 'nearest', behavior: reduced ? 'auto' : 'smooth' });
        }
      }
      if (modal) return;

      const width = document.documentElement.clientWidth || window.innerWidth;
      const header = document.querySelector('.app-bar')?.getBoundingClientRect();
      const main = document.querySelector('main.page')?.getBoundingClientRect();
      const topLimit = Math.max(12, (header?.bottom ?? 0) + 10);
      const bottom = bottomLimit();
      const available = Math.max(0, bottom - topLimit);
      panel.style.maxHeight = available + 'px';
      panel.style.maxWidth = Math.max(0, width - 24) + 'px';
      const { width: panelWidth, height: panelHeight } = panel.getBoundingClientRect();
      const rect = target?.getBoundingClientRect();
      const gap = 12;
      const minX = Math.max(12, Math.min((main?.left ?? 0) + 12, width - panelWidth - 12));
      const maxX = Math.max(minX, width - panelWidth - 12);
      const maxY = Math.max(topLimit, bottom - panelHeight);
      let left = minX, top = step ? topLimit : maxY;
      if (rect) {
        if (rect.right + gap <= maxX) {
          left = rect.right + gap; top = rect.top;
        } else if (rect.left - panelWidth - gap >= minX) {
          left = rect.left - panelWidth - gap; top = rect.top;
        } else {
          left = rect.left;
          if (rect.bottom + gap <= maxY) top = rect.bottom + gap;
          else if (rect.top - panelHeight - gap >= topLimit) top = rect.top - panelHeight - gap;
          else top = rect.top - topLimit >= bottom - rect.bottom ? topLimit : maxY;
        }
      }
      panel.style.left = Math.max(minX, Math.min(maxX, left)) + 'px';
      panel.style.top = Math.max(topLimit, Math.min(maxY, top)) + 'px';
    }
    function schedule() {
      window.cancelAnimationFrame(frame);
      frame = window.requestAnimationFrame(layout);
    }
    function isInsidePanel(record: MutationRecord) {
      return panel?.contains(record.target) || record.attributeName === 'data-guide-highlight';
    }
    const observer = new MutationObserver(records => { if (records.some(record => !isInsidePanel(record))) schedule(); });
    observer.observe(document.body, { childList: true, subtree: true, attributes: true,
      attributeFilter: ['open', 'hidden', 'aria-hidden', 'aria-selected', 'data-pane'] });
    const sizes = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(schedule);
    sizes?.observe(panel);
    const workspace = document.querySelector('.workspace-content');
    if (workspace) sizes?.observe(workspace);
    window.addEventListener('resize', schedule);
    window.addEventListener('scroll', schedule, true);
    schedule();
    return () => {
      observer.disconnect();
      sizes?.disconnect();
      window.cancelAnimationFrame(frame);
      window.removeEventListener('resize', schedule);
      window.removeEventListener('scroll', schedule, true);
      target?.removeAttribute('data-guide-highlight');
    };
  }, [panelRef, step, currentPage]);
}
