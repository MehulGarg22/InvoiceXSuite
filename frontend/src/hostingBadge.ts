/** Measure hosting corner chrome for action placement only. Never shrink the app shell. */
export function protectHostingBadge() {
  let frame: HTMLElement | null = null;
  let pending = 0;
  let clearance = -1;
  let hosted = window.location.hostname.endsWith('.netlify.app');
  const minimum = 96;
  const update = () => {
    pending = 0;
    const next = document.getElementById('nl-badge-frame');
    if (next !== frame) {
      if (frame) { resize.unobserve(frame); attributes.disconnect(); }
      frame = next;
      if (frame) { resize.observe(frame); attributes.observe(frame, {attributes: true, attributeFilter: ['style', 'hidden', 'class']}); }
    }
    hosted ||= Boolean(frame || document.querySelector('script[data-nf-variant="public"]'));
    const rect = frame?.getBoundingClientRect();
    const visible = frame && getComputedStyle(frame).visibility !== 'hidden' && frame.getClientRects().length;
    const measured = visible && rect && rect.width > 0 && rect.height > 0
      ? Math.max(0, Math.ceil(window.innerHeight - rect.top)) : 0;
    // Keep room reserved before late injection, through resizing and temporary frame removal.
    const value = Math.max(hosted ? minimum : 0, measured);
    if (value !== clearance) {
      clearance = value;
      document.documentElement.style.setProperty('--hosting-badge-clearance', value + 'px');
    }
  };
  const schedule = () => { if (!pending) pending = requestAnimationFrame(update); };
  const resize = new ResizeObserver(schedule);
  const attributes = new MutationObserver(schedule);
  const children = new MutationObserver(schedule);
  children.observe(document.body, {childList: true});
  children.observe(document.head, {childList: true});
  window.addEventListener('resize', schedule);
  update();
}
