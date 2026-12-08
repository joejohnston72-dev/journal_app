import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { Icon } from './icons';
import { CAPTURES, itemAt, MENU_HOLD_MS, type Capture } from './quickMenu';

/** Menu items, bottom to top: Thought sits nearest the +. */
const STACK = [...CAPTURES].reverse();
const ITEM_H = 56;

/**
 * While the + is pressed, iPhone must not start selecting text under the finger
 * (that broke the slide). html[data-holding] turns selection off everywhere.
 */
function holding(on: boolean) {
  const root = globalThis.document?.documentElement;
  if (!root) return;
  if (on) {
    root.dataset.holding = '';
    globalThis.getSelection?.()?.removeAllRanges();
  } else delete root.dataset.holding;
}

export function QuickAdd({ onPick }: { onPick: (c: Capture) => void }) {
  const [open, setOpen] = useState(false);
  const [over, setOver] = useState<number | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const start = useRef<{ y: number; held: boolean } | null>(null);
  const firstItem = useRef<HTMLButtonElement>(null);

  useEffect(() => () => clearTimeout(timer.current), []);
  useEffect(() => {
    if (open && start.current === null) firstItem.current?.focus();
  }, [open]);

  const choose = (c: Capture) => {
    setOpen(false);
    setOver(null);
    onPick(c);
  };

  const down = (e: PointerEvent<HTMLButtonElement>) => {
    if (e.button !== 0) return;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    holding(true);
    start.current = { y: e.clientY, held: false };
    timer.current = setTimeout(() => {
      if (start.current) start.current.held = true;
      setOpen(true);
    }, MENU_HOLD_MS);
  };
  const move = (e: PointerEvent<HTMLButtonElement>) => {
    if (!start.current?.held) return;
    setOver(itemAt(start.current.y - e.clientY, ITEM_H, STACK.length));
  };
  const up = () => {
    holding(false);
    clearTimeout(timer.current);
    const s = start.current;
    start.current = null;
    if (!s) return;
    if (!s.held) return choose('thought'); // a plain tap
    if (over !== null) return choose(STACK[over]!.id);
    // Let go without sliding: the menu stays open to tap.
  };

  return (
    <>
      {open && <div className="quick-scrim" onClick={() => setOpen(false)} aria-hidden="true" />}
      {open && <p className="quick-hint">Slide up the line and let go on a dot to choose.</p>}
      <div className="quick-wrap">
      {open && (
        <div className="quick-menu" role="menu" aria-label="Capture">
          {[...STACK].reverse().map((c) => {
            const i = STACK.indexOf(c);
            return (
              <button
                key={c.id}
                ref={i === STACK.length - 1 ? firstItem : undefined}
                role="menuitem"
                className="quick-item"
                data-over={over === i || undefined}
                onClick={() => choose(c.id)}
              >
                <span className="quick-label">{c.label}</span>
                <span className="quick-dot" aria-hidden="true" />
              </button>
            );
          })}
        </div>
      )}
      <button
        className="quick-add"
        aria-label="Quick thought"
        aria-haspopup="menu"
        aria-expanded={open}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={() => {
          holding(false);
          clearTimeout(timer.current);
          start.current = null;
        }}
        onContextMenu={(e) => e.preventDefault()}
        onClick={(e) => {
          if (e.detail === 0) choose('thought'); // keyboard: Enter opens a thought
        }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowUp') {
            e.preventDefault();
            setOpen(true);
          } else if (e.key === 'Escape') setOpen(false);
        }}
      >
        <Icon name="plus" />
      </button>
      </div>
    </>
  );
}
