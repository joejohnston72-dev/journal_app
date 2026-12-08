/**
 * Getting new versions onto the phone (UX-3). A Home Screen app often resumes
 * instead of reloading, so it would keep showing an old version for days.
 * Here it checks for an update each time it comes to the front, and once a new
 * version has taken over it reloads at a quiet moment: straight away if it has
 * only just opened, otherwise the next time it goes to the background.
 * Entries are never at risk: every keystroke is already saved.
 */

export const FRESH_LAUNCH_MS = 4000;

interface Deps {
  sw: Pick<ServiceWorkerContainer, 'register' | 'addEventListener' | 'controller'>;
  doc: Pick<Document, 'addEventListener' | 'visibilityState'>;
  reload: () => void;
  now: () => number;
}

export function keepUpToDate(url: string, d: Deps): void {
  const launchedAt = d.now();
  // No controller yet = first install; nothing old is showing, so no reload needed.
  const hadController = Boolean(d.sw.controller);
  let pending = false;

  void d.sw.register(url).then((reg) => {
    d.doc.addEventListener('visibilitychange', () => {
      if (d.doc.visibilityState === 'visible') void reg.update().catch(() => {});
    });
  });

  d.sw.addEventListener('controllerchange', () => {
    if (!hadController) return;
    if (d.now() - launchedAt < FRESH_LAUNCH_MS) d.reload();
    else pending = true;
  });

  d.doc.addEventListener('visibilitychange', () => {
    if (pending && d.doc.visibilityState === 'hidden') {
      pending = false;
      d.reload();
    }
  });
}
