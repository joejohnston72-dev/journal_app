// NOTIF-1: the morning reminder. Supabase runs this every few minutes (pg_cron,
// see docs/how-to-use.md). It sends one calm notification per phone, once a
// day at the time chosen in Settings, and forgets phones that have gone away.
// No libraries: Web Push is done with WebCrypto in ./webpush.ts.
import { isDue, send, type Vapid } from './webpush.ts';

declare const Deno: { env: { get(k: string): string | undefined }; serve(h: (r: Request) => Response | Promise<Response>): void };

const env = (k: string) => {
  const v = Deno.env.get(k);
  if (!v) throw new Error(`Missing secret ${k}`);
  return v;
};

Deno.serve(async (req) => {
  // Only the scheduler (or you, with the secret) may run it.
  if (req.headers.get('x-cron-secret') !== env('CRON_SECRET')) return new Response('Not allowed', { status: 401 });

  const url = env('SUPABASE_URL');
  const key = env('SUPABASE_SERVICE_ROLE_KEY');
  const rest = (path: string, init: RequestInit = {}) =>
    fetch(`${url}/rest/v1/${path}`, { ...init, headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', ...init.headers } });
  const vapid: Vapid = { publicKey: env('VAPID_PUBLIC_KEY'), privateJwk: JSON.parse(env('VAPID_PRIVATE_JWK')), subject: env('VAPID_SUBJECT') };

  const rows = (await (await rest('push_subscriptions?select=endpoint,p256dh,auth,remind_at,tz,last_sent&enabled=eq.true')).json()) as {
    endpoint: string;
    p256dh: string;
    auth: string;
    remind_at: string;
    tz: string;
    last_sent: string | null;
  }[];

  const now = new Date();
  let sent = 0;
  for (const row of rows) {
    const { due, date } = isDue(row, now);
    if (!due) continue;
    const where = `push_subscriptions?endpoint=eq.${encodeURIComponent(row.endpoint)}`;
    const status = await send(row, { title: 'Good morning', body: 'Your page is ready when you are.', url: './' }, vapid);
    if (status === 404 || status === 410) await rest(where, { method: 'DELETE' });
    else if (status < 300) {
      sent++;
      await rest(where, { method: 'PATCH', body: JSON.stringify({ last_sent: date }) });
    }
  }
  return new Response(JSON.stringify({ checked: rows.length, sent }), { headers: { 'Content-Type': 'application/json' } });
});
