/**
 * UX-3, "Start my morning": a Shortcut (Action Button, Siri, or when the
 * alarm stops) opens the app at ?begin, which goes straight into the session.
 * The flag is removed from the address at once, so a reload or a later
 * launch from the Home Screen opens Today as usual.
 */
export const BEGIN_PARAM = 'begin';

export function startFromLink(
  loc: Pick<Location, 'search' | 'pathname' | 'hash'> | undefined,
  hist: Pick<History, 'replaceState'> | undefined,
): boolean {
  if (!loc) return false;
  const q = new URLSearchParams(loc.search);
  if (!q.has(BEGIN_PARAM)) return false;
  q.delete(BEGIN_PARAM);
  const rest = q.toString();
  hist?.replaceState(null, '', `${loc.pathname}${rest ? `?${rest}` : ''}${loc.hash}`);
  return true;
}

/** The address to put in the Shortcut's "Open URLs" action. */
export function startLink(appUrl: string): string {
  const u = new URL(appUrl);
  u.searchParams.set(BEGIN_PARAM, '');
  return u.toString().replace(/=$/, '').replace('=&', '&');
}
