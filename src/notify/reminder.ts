import { supabase } from '../lib/supabase';
import { fromB64url } from '../../supabase/functions/send-reminders/webpush';

/**
 * NOTIF-1, the morning reminder: this phone asks the browser for a push
 * address and gives it to the server with the time and time zone. The server
 * (supabase/functions/send-reminders) sends one calm notification a day.
 * Needs the server set up and the app on the Home Screen.
 */

export const VAPID_PUBLIC_KEY = import.meta.env.VITE_VAPID_PUBLIC_KEY ?? '';
const TIME_KEY = 'daybook.reminderTime';

export type ReminderReadiness = 'ready' | 'no-push' | 'no-server' | 'signed-out';

export function reminderReadiness(signedIn: boolean): ReminderReadiness {
  if (!('serviceWorker' in navigator) || !('PushManager' in window)) return 'no-push';
  if (!supabase || !VAPID_PUBLIC_KEY) return 'no-server';
  return signedIn ? 'ready' : 'signed-out';
}

export function savedReminderTime(): string {
  return localStorage.getItem(TIME_KEY) ?? '07:00';
}

async function subscription(create: boolean): Promise<PushSubscription | null> {
  const reg = await navigator.serviceWorker.ready;
  const existing = await reg.pushManager.getSubscription();
  if (existing || !create) return existing;
  const key = fromB64url(VAPID_PUBLIC_KEY);
  return reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key.buffer.slice(key.byteOffset, key.byteOffset + key.byteLength) as ArrayBuffer });
}

/** Turns the reminder on (or moves its time). */
export async function setReminder(time: string): Promise<void> {
  if (!supabase) throw new Error('The server isn’t set up yet.');
  if ((await Notification.requestPermission()) !== 'granted') throw new Error('Notifications are off for Daybook in iPhone Settings.');
  const sub = await subscription(true);
  const json = sub!.toJSON();
  const { error } = await supabase.from('push_subscriptions').upsert({
    endpoint: json.endpoint,
    p256dh: json.keys?.p256dh,
    auth: json.keys?.auth,
    remind_at: time,
    tz: Intl.DateTimeFormat().resolvedOptions().timeZone,
    enabled: true,
    updated_at: new Date().toISOString(),
  });
  if (error) throw new Error(error.message);
  localStorage.setItem(TIME_KEY, time);
}

export async function reminderOn(): Promise<boolean> {
  if (!supabase) return false;
  const sub = await subscription(false).catch(() => null);
  if (!sub) return false;
  const { data } = await supabase.from('push_subscriptions').select('enabled').eq('endpoint', sub.endpoint).maybeSingle();
  return Boolean(data?.enabled);
}

export async function turnReminderOff(): Promise<void> {
  const sub = await subscription(false);
  if (supabase && sub) await supabase.from('push_subscriptions').update({ enabled: false }).eq('endpoint', sub.endpoint);
}
