/**
 * One Tab stop for the whole timeline.
 *
 *   Tab ─► the current message ─► its links, picture, reactions ─► the composer
 *            ▲ up / down move to another message
 *
 * Every row used to be a stop, and every link in every row, so reaching the composer took
 * hundreds of presses. This works on the page and not through props: which row is current changes
 * with every arrow press, and passing that down would draw all of the loaded messages again.
 */
const ROW = '[data-message-id]';
const CONTROLS =
  'a[href], button, input, summary, iframe, audio[controls], video[controls], [tabindex]';
/** Holds the tabindex a control had, while its row is not the current one. */
const SAVED = 'data-row-tabindex';

const rowOf = (target: EventTarget | null): HTMLElement | null =>
  target instanceof Element ? target.closest<HTMLElement>(ROW) : null;

const suspend = (row: HTMLElement) => {
  row.tabIndex = -1;
  row.querySelectorAll<HTMLElement>(CONTROLS).forEach((control) => {
    if (control.hasAttribute(SAVED) || control.getAttribute('tabindex') === '-1') return;
    control.setAttribute(SAVED, control.getAttribute('tabindex') ?? '');
    control.tabIndex = -1;
  });
};

const resume = (row: HTMLElement) => {
  row.tabIndex = 0;
  row.querySelectorAll<HTMLElement>(`[${SAVED}]`).forEach((control) => {
    const saved = control.getAttribute(SAVED);
    control.removeAttribute(SAVED);
    if (saved) control.setAttribute('tabindex', saved);
    else control.removeAttribute('tabindex');
  });
};

/** @returns a function that stops managing the rows in `container` */
export const manageRows = (container: HTMLElement): (() => void) => {
  let current: HTMLElement | null = null;
  const rows = () => [...container.querySelectorAll<HTMLElement>(ROW)];

  const setCurrent = (row: HTMLElement | null) => {
    if (row === current) return;
    if (current) suspend(current);
    current = row;
    if (row) resume(row);
  };

  // Rows and what is in them come and go as history loads and reactions arrive.
  const refresh = () => {
    const all = rows();
    if (!current?.isConnected) current = null;
    if (!current) setCurrent(all[all.length - 1] ?? null);
    all.forEach((row) => {
      if (row !== current) suspend(row);
    });
  };

  let queued = false;
  const observer = new MutationObserver(() => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => {
      queued = false;
      refresh();
    });
  });

  const handleFocus = (evt: FocusEvent) => {
    const row = rowOf(evt.target);
    if (row) setCurrent(row);
  };

  const handleKey = (evt: KeyboardEvent) => {
    if (evt.key !== 'ArrowUp' && evt.key !== 'ArrowDown') return;
    if (evt.ctrlKey || evt.metaKey || evt.altKey || evt.shiftKey) return;
    // Only from the row itself: an arrow in a player or a text field is that control's own.
    const row = rowOf(evt.target);
    if (!row || evt.target !== row) return;
    const all = rows();
    const next = all[all.indexOf(row) + (evt.key === 'ArrowDown' ? 1 : -1)];
    if (!next) return;
    evt.preventDefault();
    next.focus({ preventScroll: true });
    next.scrollIntoView({ block: 'nearest' });
  };

  refresh();
  observer.observe(container, { childList: true, subtree: true });
  container.addEventListener('focusin', handleFocus);
  container.addEventListener('keydown', handleKey);
  return () => {
    observer.disconnect();
    container.removeEventListener('focusin', handleFocus);
    container.removeEventListener('keydown', handleKey);
  };
};
