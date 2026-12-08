import { useSyncExternalStore } from 'react';
import type { Session } from '@supabase/supabase-js';
import { supabase } from '../lib/supabase';
import { db } from '../db/schema';
import { syncOnce } from './engine';
import { SupabaseRemote } from './supabaseRemote';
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
  supabase.auth.onAuthStateChange((_event, s) => {
    session = s;
    set({ status: s ? 'idle' : 'signed-out', email: s?.user.email ?? null });
    if (s) soon(0);
  });
  onLocalChange(() => soon());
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
 * One account, one login (owner, 8 Dec 2026): type your email, get a 6-digit
 * code, type it in. No password to remember, and it works inside the Home
 * Screen app (a magic link would open Safari instead). The first code creates
 * the account.
 */
export async function sendCode(email: string): Promise<void> {
  if (!supabase) throw new Error('Daybook’s server isn’t connected yet.');
  const { error } = await supabase.auth.signInWithOtp({ email, options: { shouldCreateUser: true } });
  if (error) throw new Error(/rate|seconds/i.test(error.message) ? 'A code was sent a moment ago. Check your email, or try again in a minute.' : error.message);
}

export async function verifyCode(email: string, code: string): Promise<void> {
  if (!supabase) throw new Error('Daybook’s server isn’t connected yet.');
  const { error } = await supabase.auth.verifyOtp({ email, token: code.replace(/\s/g, ''), type: 'email' });
  if (error) throw new Error(/expired|invalid/i.test(error.message) ? 'That code didn’t work. Check it, or ask for a new one.' : error.message);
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
