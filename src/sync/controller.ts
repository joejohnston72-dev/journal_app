import { useSyncExternalStore } from 'react';
import type { Session } from '@supabase/supabase-js';
import { supabase } from '../lib/supabase';
import { db } from '../db/schema';
import { syncOnce } from './engine';
import { SupabaseLibraryRemote, SupabaseRemote } from './supabaseRemote';
import { LIBRARY_TABLES, pushLibrary, restoreLibrary } from './library';
import { applyTheme } from '../lib/theme';
import { onLocalChange } from './signal';
import { NetworkError } from './remote';

/**
 * Runs sync in the background of the open app: on launch, on reconnect, when
 * the app comes to the front, shortly after local saves, and every minute.
 * iPhone web apps get no background sync; server jobs do background work.
 */

export type SyncStatus = 'local-only' | 'signed-out' | 'idle' | 'syncing' | 'offline' | 'error';

export interface SyncState {
  status: SyncStatus;
  email: string | null;
  lastSyncAt: number | null;
  error: string | null;
  /** Opened from a "set your password" email: show the form to choose one. */
  recovery?: boolean;
}

let state: SyncState = {
  status: supabase ? 'signed-out' : 'local-only',
  email: null,
  lastSyncAt: null,
  error: null,
};
const subs = new Set<() => void>();
let session: Session | null = null;
let debounce: ReturnType<typeof setTimeout> | undefined;
const remote = supabase ? new SupabaseRemote(supabase) : null;
const library = supabase ? new SupabaseLibraryRemote(supabase) : null;
/** Cloud library is merged in once per launch after sign-in, then kept up to date. */
let libraryRestored = false;

function settingsStore(): Storage | undefined {
  try {
    return globalThis.localStorage;
  } catch {
    return undefined;
  }
}

function set(patch: Partial<SyncState>) {
  state = { ...state, ...patch };
  for (const fn of subs) fn();
}

export async function syncNow(): Promise<void> {
  if (!remote || !session) return;
  if (!navigator.onLine) return set({ status: 'offline' });
  set({ status: 'syncing', error: null });
  try {
    await syncOnce(db, remote);
    if (library) {
      try {
        // Restore first (adds only what's missing), so a fresh install gets everything back.
        if (!libraryRestored) {
          const r = await restoreLibrary(db, library, settingsStore());
          libraryRestored = true;
          if (r.settingsAdded) applyTheme();
        }
        await pushLibrary(db, library, settingsStore());
      } catch (e) {
        // Entries are already safe; the library retries on the next sync.
        if (e instanceof NetworkError) throw e;
        console.warn('Library sync failed', e);
      }
    }
    set({ status: 'idle', lastSyncAt: Date.now() });
  } catch (e) {
    if (e instanceof NetworkError || !navigator.onLine) set({ status: 'offline' });
    else set({ status: 'error', error: e instanceof Error ? e.message : String(e) });
  }
}

function soon(ms = 2000) {
  clearTimeout(debounce);
  debounce = setTimeout(() => void syncNow(), ms);
}

let started = false;
export function startSync(): void {
  if (started || !supabase) return;
  started = true;
  void db.meta.get('lastSyncAt').then((m) => set({ lastSyncAt: typeof m?.value === 'number' ? m.value : null }));
  supabase.auth.onAuthStateChange((event, s) => {
    if (s?.user.id !== session?.user.id) libraryRestored = false;
    session = s;
    set({ status: s ? 'idle' : 'signed-out', email: s?.user.email ?? null, ...(event === 'PASSWORD_RECOVERY' ? { recovery: true } : {}) });
    if (s) soon(0);
  });
  onLocalChange(() => soon());
  // Prompts, map, insights and sessions don't go through entries.ts, so watch their tables too.
  for (const t of LIBRARY_TABLES) {
    db.table(t).hook('creating', () => soon());
    db.table(t).hook('updating', () => soon());
  }
  window.addEventListener('online', () => soon(0));
  window.addEventListener('offline', () => set({ status: 'offline' }));
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') soon(0);
  });
  setInterval(() => {
    if (document.visibilityState === 'visible') void syncNow();
  }, 60_000);
}

/**
 * One account, one login (owner, 8 Dec 2026): email and password, typed in
 * the Home Screen app itself. (A code by email needs custom email settings on
 * Supabase's free plan, and a sign-in link would open Safari, not the app.)
 */
export async function signIn(email: string, password: string): Promise<void> {
  if (!supabase) throw new Error('Daybook’s server isn’t connected yet.');
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) throw new Error(error.message === 'Invalid login credentials' ? 'That email and password don’t match. You can set a new password below.' : error.message);
}

/** Emails a link to choose a new password. The link opens Daybook (in Safari), which shows the form. */
export async function sendPasswordLink(email: string, appUrl: string): Promise<void> {
  if (!supabase) throw new Error('Daybook’s server isn’t connected yet.');
  const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: appUrl });
  if (error) throw new Error(/rate|seconds/i.test(error.message) ? 'An email was sent a moment ago. Check your inbox, or try again in a minute.' : error.message);
}

export async function choosePassword(password: string): Promise<void> {
  if (!supabase) throw new Error('Daybook’s server isn’t connected yet.');
  if (password.length < 8) throw new Error('Use at least 8 characters.');
  const { error } = await supabase.auth.updateUser({ password });
  if (error) throw new Error(error.message);
  set({ recovery: false });
}

export async function signOut(): Promise<void> {
  await supabase?.auth.signOut();
}

export function useSyncState(): SyncState {
  return useSyncExternalStore(
    (fn) => {
      subs.add(fn);
      return () => subs.delete(fn);
    },
    () => state,
  );
}
