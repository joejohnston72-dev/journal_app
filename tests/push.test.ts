import { describe, expect, it } from 'vitest';
import { b64url, deriveKeys, encryptPayload, fromB64url, isDue, newVapidKeys, vapidToken } from '../supabase/functions/send-reminders/webpush';

const buf = (u: Uint8Array) => u.buffer.slice(u.byteOffset, u.byteOffset + u.byteLength) as ArrayBuffer;

describe('morning reminder by Web Push (NOTIF-1)', () => {
  it('encrypts so only the phone can read it (RFC 8291 round trip)', async () => {
    const ua = (await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits'])) as CryptoKeyPair;
    const uaPublic = new Uint8Array(await crypto.subtle.exportKey('raw', ua.publicKey));
    const auth = crypto.getRandomValues(new Uint8Array(16));
    const body = await encryptPayload('{"title":"Good morning"}', { p256dh: b64url(uaPublic), auth: b64url(auth) });

    // The phone's side: read the header, derive the same keys, decrypt.
    const salt = body.slice(0, 16);
    const idlen = body[20]!;
    const asPublic = body.slice(21, 21 + idlen);
    const cipher = body.slice(21 + idlen);
    const as = await crypto.subtle.importKey('raw', buf(asPublic), { name: 'ECDH', namedCurve: 'P-256' }, false, []);
    const ecdh = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: as }, ua.privateKey, 256));
    const { cek, nonce } = await deriveKeys(auth, ecdh, uaPublic, asPublic, salt);
    const key = await crypto.subtle.importKey('raw', buf(cek), 'AES-GCM', false, ['decrypt']);
    const plain = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: buf(nonce) }, key, buf(cipher)));
    expect(plain.at(-1)).toBe(2);
    expect(new TextDecoder().decode(plain.slice(0, -1))).toBe('{"title":"Good morning"}');
  });

  it('signs a VAPID token the push service can check', async () => {
    const keys = await newVapidKeys();
    const jwt = await vapidToken('https://web.push.apple.com/abc', 'mailto:me@example.com', keys.privateJwk, 1_765_000_000_000);
    const [h, c, s] = jwt.split('.');
    const claims = JSON.parse(new TextDecoder().decode(fromB64url(c!)));
    expect(claims).toMatchObject({ aud: 'https://web.push.apple.com', sub: 'mailto:me@example.com' });
    const pub = await crypto.subtle.importKey('raw', buf(fromB64url(keys.publicKey)), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
    const ok = await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, pub, buf(fromB64url(s!)), buf(new TextEncoder().encode(`${h}.${c}`)));
    expect(ok).toBe(true);
  });

  it('is due once a day at your local time, and never hours late', () => {
    const row = { remind_at: '06:45', tz: 'Europe/London', last_sent: null };
    const at = (iso: string) => isDue(row, new Date(iso));
    expect(at('2026-12-08T06:40:00Z').due).toBe(false);
    expect(at('2026-12-08T06:46:00Z')).toEqual({ due: true, date: '2026-12-08' });
    expect(isDue({ ...row, last_sent: '2026-12-08' }, new Date('2026-12-08T06:50:00Z')).due).toBe(false);
    expect(at('2026-12-08T09:30:00Z').due).toBe(false);
    // Summer time: 06:45 in London is 05:45 UTC.
    expect(at('2026-07-01T05:50:00Z').due).toBe(true);
  });
});

describe('one login, no keys in sight (owner, 8 Dec 2026)', () => {
  it('Settings asks only for your email and password, with a way to set one, and never shows keys', async () => {
    const { readFileSync } = await import('node:fs');
    const src = readFileSync(new URL('../src/ui/Settings.tsx', import.meta.url), 'utf8');
    expect(src).toContain('Forgot or never set a password?');
    expect(src).not.toMatch(/VAPID|reminder keys|private key/i);
  });
});
