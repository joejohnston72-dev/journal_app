/**
 * NOTIF-1: Web Push with no library, only WebCrypto (works in Supabase's Deno
 * and in Node for tests). Encryption is RFC 8291 (aes128gcm) and sender
 * identity is VAPID (RFC 8292). Pure functions; no network here except send().
 */

const enc = new TextEncoder();

export function b64url(bytes: Uint8Array): string {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function fromB64url(s: string): Uint8Array {
  const t = s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4);
  const bin = atob(t);
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

function concat(...parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}

const buf = (u: Uint8Array): ArrayBuffer => u.buffer.slice(u.byteOffset, u.byteOffset + u.byteLength) as ArrayBuffer;

async function hmac(key: Uint8Array, data: Uint8Array): Promise<Uint8Array> {
  const k = await crypto.subtle.importKey('raw', buf(key), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return new Uint8Array(await crypto.subtle.sign('HMAC', k, buf(data)));
}

/** RFC 8291 key schedule: the content key and nonce for one message. */
export async function deriveKeys(authSecret: Uint8Array, ecdhSecret: Uint8Array, uaPublic: Uint8Array, asPublic: Uint8Array, salt: Uint8Array) {
  const prkKey = await hmac(authSecret, ecdhSecret);
  const ikm = await hmac(prkKey, concat(enc.encode('WebPush: info\0'), uaPublic, asPublic, new Uint8Array([1])));
  const prk = await hmac(salt, ikm);
  const cek = (await hmac(prk, concat(enc.encode('Content-Encoding: aes128gcm\0'), new Uint8Array([1])))).slice(0, 16);
  const nonce = (await hmac(prk, concat(enc.encode('Content-Encoding: nonce\0'), new Uint8Array([1])))).slice(0, 12);
  return { cek, nonce };
}

export interface PushKeys {
  /** The browser's public key (p256dh), base64url. */
  p256dh: string;
  /** The browser's auth secret, base64url. */
  auth: string;
}

/** Encrypts one payload for one browser subscription (a single aes128gcm record). */
export async function encryptPayload(payload: string, keys: PushKeys, salt = crypto.getRandomValues(new Uint8Array(16))): Promise<Uint8Array> {
  const uaPublic = fromB64url(keys.p256dh);
  const authSecret = fromB64url(keys.auth);
  const as = (await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits'])) as CryptoKeyPair;
  const asPublic = new Uint8Array(await crypto.subtle.exportKey('raw', as.publicKey));
  const ua = await crypto.subtle.importKey('raw', buf(uaPublic), { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const ecdh = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: ua }, as.privateKey, 256));
  const { cek, nonce } = await deriveKeys(authSecret, ecdh, uaPublic, asPublic, salt);
  const key = await crypto.subtle.importKey('raw', buf(cek), 'AES-GCM', false, ['encrypt']);
  const plain = concat(enc.encode(payload), new Uint8Array([2]));
  const cipher = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: buf(nonce) }, key, buf(plain)));
  const rs = new Uint8Array([0, 0, 16, 0]); // record size 4096
  return concat(salt, rs, new Uint8Array([asPublic.length]), asPublic, cipher);
}

/** VAPID: a short-lived ES256 token naming us to the push service. */
export async function vapidToken(endpoint: string, subject: string, privateJwk: JsonWebKey, now = Date.now()): Promise<string> {
  const header = b64url(enc.encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  const claims = b64url(enc.encode(JSON.stringify({ aud: new URL(endpoint).origin, exp: Math.floor(now / 1000) + 12 * 3600, sub: subject })));
  const key = await crypto.subtle.importKey('jwk', privateJwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const sig = new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, buf(enc.encode(`${header}.${claims}`))));
  return `${header}.${claims}.${b64url(sig)}`;
}

export interface Vapid {
  publicKey: string;
  privateJwk: JsonWebKey;
  subject: string;
}

/** Sends one push. Returns the push service's status: 201 sent, 404/410 the subscription is gone. */
export async function send(sub: { endpoint: string } & PushKeys, payload: object, vapid: Vapid, fetcher: typeof fetch = fetch): Promise<number> {
  const body = await encryptPayload(JSON.stringify(payload), sub);
  const jwt = await vapidToken(sub.endpoint, vapid.subject, vapid.privateJwk);
  const res = await fetcher(sub.endpoint, {
    method: 'POST',
    headers: {
      'Content-Encoding': 'aes128gcm',
      'Content-Type': 'application/octet-stream',
      TTL: String(6 * 3600),
      Urgency: 'normal',
      Authorization: `vapid t=${jwt}, k=${vapid.publicKey}`,
    },
    body: buf(body),
  });
  return res.status;
}

/** One-time setup: a new VAPID key pair. The public key goes to the app, the private one to server secrets. */
export async function newVapidKeys(): Promise<{ publicKey: string; privateJwk: JsonWebKey }> {
  const kp = (await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'])) as CryptoKeyPair;
  const publicKey = b64url(new Uint8Array(await crypto.subtle.exportKey('raw', kp.publicKey)));
  const privateJwk = await crypto.subtle.exportKey('jwk', kp.privateKey);
  return { publicKey, privateJwk };
}

// ---------- When is a reminder due ----------

export interface ReminderRow {
  /** Local time, "HH:MM" or "HH:MM:SS". */
  remind_at: string;
  /** IANA zone, e.g. Europe/London. */
  tz: string;
  /** Local date (YYYY-MM-DD) of the last one sent. */
  last_sent: string | null;
}

/** Local date and minutes past midnight in a zone. */
export function localNow(now: Date, tz: string): { date: string; minutes: number } {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-GB', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
      .formatToParts(now)
      .map((p) => [p.type, p.value]),
  );
  return { date: `${parts.year}-${parts.month}-${parts.day}`, minutes: Number(parts.hour) * 60 + Number(parts.minute) };
}

/** Due once a day, at or after its time, and only within two hours of it (a late run never nags at lunchtime). */
export const LATE_LIMIT_MIN = 120;
export function isDue(row: ReminderRow, now: Date): { due: boolean; date: string } {
  const { date, minutes } = localNow(now, row.tz);
  const [h, m] = row.remind_at.split(':').map(Number);
  const at = h! * 60 + m!;
  const due = row.last_sent !== date && minutes >= at && minutes - at <= LATE_LIMIT_MIN;
  return { due, date };
}
