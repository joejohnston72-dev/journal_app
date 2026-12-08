/**
 * RIT-2: keep the screen on during a sit (Screen Wake Lock, iOS 18.4+).
 * iOS drops the lock when the app goes to the background, so it is asked
 * for again when the app comes back. Returns a release function.
 */
type Sentinel = { release: () => Promise<void> };
type WakeNav = Navigator & { wakeLock?: { request: (t: 'screen') => Promise<Sentinel> } };

export function keepScreenOn(nav: WakeNav | undefined = globalThis.navigator as WakeNav | undefined, doc: Document | undefined = globalThis.document): () => void {
  if (!nav?.wakeLock || !doc) return () => {};
  let lock: Sentinel | null = null;
  let active = true;
  const ask = () => {
    if (!active || doc.visibilityState !== 'visible') return;
    nav.wakeLock!.request('screen').then(
      (l) => {
        if (active) lock = l;
        else void l.release();
      },
      () => {},
    );
  };
  ask();
  doc.addEventListener('visibilitychange', ask);
  return () => {
    active = false;
    doc.removeEventListener('visibilitychange', ask);
    void lock?.release().catch(() => {});
  };
}
