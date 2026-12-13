/**
 * Keeps the writing caret in view while typing on iPhone (CAP-1, UX-3).
 * iOS does not scroll a fixed, full-screen editor when the keyboard covers its lower half,
 * so the editor shrinks to the space above the keyboard and scrolls the caret into view itself.
 */

/** Height of the on-screen keyboard (0 when hidden), from the visual viewport. */
export function keyboardInset(innerHeight: number, viewportHeight: number, viewportOffsetTop: number): number {
  return Math.max(0, Math.round(innerHeight - viewportHeight - viewportOffsetTop));
}

/** How far to scroll so a caret line sits inside the visible area, keeping `margin` clear at the bottom. 0 = already visible. */
export function scrollDelta(caretTop: number, caretBottom: number, viewTop: number, viewBottom: number, margin: number): number {
  const limit = viewBottom - margin;
  if (caretBottom > limit) return caretBottom - limit;
  if (caretTop < viewTop) return caretTop - viewTop;
  return 0;
}

const COPIED = [
  'boxSizing', 'paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft',
  'borderTopWidth', 'borderRightWidth', 'borderBottomWidth', 'borderLeftWidth',
  'fontFamily', 'fontSize', 'fontWeight', 'fontStyle', 'letterSpacing', 'lineHeight',
  'textTransform', 'wordSpacing', 'textIndent', 'tabSize',
] as const;

/** Top and bottom of the caret line, in pixels from the top of the textarea's box. */
function caretLine(el: HTMLTextAreaElement): { top: number; bottom: number } {
  const cs = getComputedStyle(el);
  const div = document.createElement('div');
  for (const p of COPIED) div.style[p] = cs[p];
  Object.assign(div.style, {
    position: 'absolute', visibility: 'hidden', top: '0', left: '-9999px',
    width: `${el.getBoundingClientRect().width}px`, whiteSpace: 'pre-wrap', overflowWrap: 'break-word',
  });
  div.textContent = el.value.slice(0, el.selectionEnd ?? el.value.length);
  const mark = document.createElement('span');
  mark.textContent = '​';
  div.appendChild(mark);
  document.body.appendChild(div);
  const top = mark.offsetTop;
  const bottom = top + (mark.offsetHeight || parseFloat(cs.lineHeight) || 24);
  div.remove();
  return { top, bottom };
}

/** Scrolls the editor so the caret line is visible above the keyboard and the floating Done button. */
export function keepCaretVisible(el: HTMLTextAreaElement): void {
  const scroller = el.closest('.editor-scroll');
  if (!scroller || document.activeElement !== el) return;
  const box = el.getBoundingClientRect();
  const view = scroller.getBoundingClientRect();
  const line = caretLine(el);
  const margin = el.closest('.editor')?.querySelector('.write-dock') ? 110 : 32;
  const d = scrollDelta(box.top + line.top, box.top + line.bottom, view.top, view.bottom, margin);
  if (d !== 0) scroller.scrollTop += d;
}

/** Tracks the keyboard while the editor is open: sets `--kb` on the page and keeps the caret in view. Returns a clean-up. */
export function watchKeyboard(): () => void {
  const vv = window.visualViewport;
  if (!vv) return () => {};
  const root = document.documentElement;
  const update = () => {
    root.style.setProperty('--kb', `${keyboardInset(window.innerHeight, vv.height, vv.offsetTop)}px`);
    const active = document.activeElement;
    if (active instanceof HTMLTextAreaElement) requestAnimationFrame(() => keepCaretVisible(active));
  };
  update();
  vv.addEventListener('resize', update);
  vv.addEventListener('scroll', update);
  return () => {
    vv.removeEventListener('resize', update);
    vv.removeEventListener('scroll', update);
    root.style.removeProperty('--kb');
  };
}
