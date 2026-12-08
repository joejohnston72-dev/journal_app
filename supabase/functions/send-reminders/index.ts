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

type Rest = (path: string, init?: RequestInit) => Promise<Response>;

function restFor(): Rest {
  const url = env('SUPABASE_URL');
  const key = env('SUPABASE_SERVICE_ROLE_KEY');
  return (path, init = {}) =>
    fetch(`${url}/rest/v1/${path}`, { ...init, headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', ...init.headers } });
}

/** The key pair lives in Vault (read by daybook_push_config, service role only); env secrets are a fallback. */
async function keys(rest: Rest): Promise<{ publicKey: string; privateJwk: JsonWebKey }> {
  const res = await rest('rpc/daybook_push_config', { method: 'POST', body: '{}' });
  if (res.ok) {
    const c = (await res.json()) as { vapid_public_key?: string; vapid_private_jwk?: string } | null;
    if (c?.vapid_public_key && c.vapid_private_jwk) return { publicKey: c.vapid_public_key, privateJwk: JSON.parse(c.vapid_private_jwk) };
  }
  return { publicKey: env('VAPID_PUBLIC_KEY'), privateJwk: JSON.parse(env('VAPID_PRIVATE_JWK')) };
}

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
};

Deno.serve(async (req) => {
  // The app asks for the public key with a GET, so the owner never handles keys (8 Dec 2026).
  // The public key is public by design; the private one never leaves this function.
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method === 'GET') {
    const { publicKey } = await keys(restFor());
    return new Response(JSON.stringify({ publicKey }), { headers: { ...CORS, 'Content-Type': 'application/json' } });
  }

  // Sending: only the scheduler (or you, with the secret) may run it.
  if (req.headers.get('x-cron-secret') !== env('CRON_SECRET')) return new Response('Not allowed', { status: 401 });

  const rest = restFor();
  const vapid: Vapid = { ...(await keys(rest)), subject: env('VAPID_SUBJECT') };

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
