import { useEffect, useState, type ReactNode } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db/schema';
import { exportSnapshot, restoreSnapshot, snapshotFileName } from '../backup/snapshot';
import { signIn, signOut, syncNow, useSyncState } from '../sync/controller';
import { timeAgo } from '../lib/format';
import { chooseTheme, getTheme, THEME_NAMES, type Theme } from '../lib/theme';
import { exportFeedback, importPrompts, parsePromptText } from '../prompts/library';
import { GENERATOR_INSTRUCTIONS } from '../prompts/generator';
import { motionStatus } from './motion';
import { startLink } from '../session/link';
import { newVapidKeys } from '../../supabase/functions/send-reminders/webpush';
import { reminderOn, reminderReadiness, savedReminderTime, setReminder, turnReminderOff } from '../notify/reminder';

/**
 * Settings, grouped by what you're trying to do (owner asked for clearer, 8 Dec 2026).
 * Each item: a title, one plain line on what it does, then its controls.
 */
export function Settings() {
  return (
    <main className="screen settings">
      <h1>Settings</h1>
      <Group title="Your morning">
        <NotificationSection />
        <ShortcutSection />
        <AppearanceSection />
      </Group>
      <Group title="Keeping your writing safe">
        <SyncSection />
        <BackupSection />
      </Group>
      <Group title="Prompts">
        <PromptsSection />
      </Group>
      <Group title="This phone">
        <StorageSection />
      </Group>
    </main>
  );
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="settings-section" aria-label={title}>
      <h2>{title}</h2>
      <div className="settings-group">{children}</div>
    </section>
  );
}

function Item({ title, desc, children }: { title: string; desc: string; children?: ReactNode }) {
  return (
    <div className="settings-item">
      <p className="settings-title">{title}</p>
      <p className="settings-desc">{desc}</p>
      {children}
    </div>
  );
}

function SyncSection() {
  const s = useSyncState();
  const unsynced = useLiveQuery(() => db.entries.where('dirty').equals(1).count(), []);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  return (
    <>
      <Item title="Server backup" desc="Copies every entry to your own Supabase server, so nothing is lost if this phone is.">
        {s.status === 'local-only' && (
          <p className="small">Not set up yet, so your writing is on this phone only. Use a backup file (below) until it is.</p>
        )}
        {s.status === 'signed-out' && (
          <>
            <p className="small">Sign in once on this phone with the account you made in Supabase.</p>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setMsg(null);
                setBusy(true);
                try {
                  await signIn(email.trim(), password);
                  setPassword('');
                } catch (err) {
                  setMsg(err instanceof Error ? err.message : String(err));
                } finally {
                  setBusy(false);
                }
              }}
            >
              <input className="field" type="email" autoComplete="username" placeholder="Email" value={email} onChange={(e) => setEmail(e.target.value)} required />
              <input className="field" type="password" autoComplete="current-password" placeholder="Password" value={password} onChange={(e) => setPassword(e.target.value)} required />
              <button className="btn btn-primary" disabled={busy}>
                {busy ? 'Signing in…' : 'Sign in'}
              </button>
            </form>
          </>
        )}
        {['idle', 'syncing', 'offline', 'error'].includes(s.status) && (
          <>
            <p className="small">
              Signed in as {s.email}. Last backed up {timeAgo(s.lastSyncAt)}.
              {unsynced ? ` ${unsynced} ${unsynced === 1 ? 'entry is' : 'entries are'} waiting to back up.` : ' Everything is backed up.'}
            </p>
            {s.status === 'offline' && <p className="muted small">Offline. Writing still saves here and backs up when you reconnect.</p>}
            {s.status === 'error' && <p className="marker small">Backup paused: {s.error}. Your writing is safe on this phone.</p>}
            <div className="row">
              <button className="btn" disabled={s.status === 'syncing'} onClick={() => void syncNow()}>
                {s.status === 'syncing' ? 'Backing up…' : 'Back up now'}
              </button>
              <button className="btn btn-quiet" onClick={() => void signOut()}>
                Sign out
              </button>
            </div>
          </>
        )}
        {msg && <p className="marker small">{msg}</p>}
      </Item>
    </>
  );
}

function BackupSection() {
  const [msg, setMsg] = useState<string | null>(null);

  const download = async () => {
    const snap = await exportSnapshot(db);
    const file = new File([JSON.stringify(snap, null, 2)], snapshotFileName(), { type: 'application/json' });
    if (navigator.canShare?.({ files: [file] })) {
      try {
        await navigator.share({ files: [file] });
        return;
      } catch {
        /* cancelled: fall through to download */
      }
    }
    const url = URL.createObjectURL(file);
    const a = Object.assign(document.createElement('a'), { href: url, download: file.name });
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  };

  const restore = async (f: File | undefined) => {
    if (!f) return;
    setMsg(null);
    try {
      const r = await restoreSnapshot(db, await f.text());
      setMsg(`Restored ${r.entriesAdded} entries and ${r.revisionsAdded} versions. ${r.entriesSkipped} already here were left untouched.`);
    } catch (e) {
      setMsg(e instanceof Error ? e.message : String(e));
    }
  };

  return (
    <>
      <Item title="Backup file" desc="Saves every entry and every version as one file you keep, in Files or anywhere you like.">
        <div className="row">
          <button className="btn" onClick={() => void download()}>
            Download backup
          </button>
          <label className="btn btn-quiet">
            Restore from file
            <input type="file" accept="application/json,.json" hidden onChange={(e) => void restore(e.target.files?.[0])} />
          </label>
        </div>
        <p className="settings-note">Restoring only adds what’s missing. It never overwrites anything on this phone.</p>
        {msg && <p className="small">{msg}</p>}
      </Item>
    </>
  );
}

function NotificationSection() {
  const sync = useSyncState();
  const readiness = reminderReadiness(sync.email !== null);
  const [time, setTime] = useState(savedReminderTime);
  const [on, setOn] = useState<boolean | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  useEffect(() => {
    if (readiness === 'ready') void reminderOn().then(setOn);
  }, [readiness]);

  const save = async () => {
    setMsg(null);
    try {
      await setReminder(time);
      setOn(true);
      setMsg(`Set for ${time} each morning.`);
    } catch (e) {
      setMsg(e instanceof Error ? e.message : String(e));
    }
  };

  return (
    <>
      <Item title="Morning reminder" desc="One gentle notification a day, at the time you choose. No badges, no evening check-ins.">
        {readiness === 'no-push' && <p className="small">On iPhone, reminders work once Daybook is on your Home Screen: Share, then Add to Home Screen.</p>}
        {readiness === 'no-server' && (
          <>
            <p className="settings-note">Waiting for the one-time server setup (How to use → Morning reminder).</p>
            <details className="settings-more">
              <summary>Setup: make reminder keys</summary>
              <ReminderKeys />
            </details>
          </>
        )}
        {readiness === 'signed-out' && <p className="settings-note">Sign in under Server backup (below) first, so the server knows where to send it.</p>}
        {readiness === 'ready' && (
          <>
            <label className="row settings-row">
              <span>Time</span>
              <input className="field field-inline" type="time" value={time} onChange={(e) => setTime(e.target.value)} />
            </label>
            <div className="row">
              <button className="btn btn-primary" onClick={() => void save()}>
                {on ? 'Update time' : 'Turn on'}
              </button>
              {on && (
                <button
                  className="btn btn-quiet small"
                  onClick={async () => {
                    await turnReminderOff();
                    setOn(false);
                    setMsg('Reminder off.');
                  }}
                >
                  Turn off
                </button>
              )}
            </div>
          </>
        )}
        {msg && (
          <p className="small" role="status">
            {msg}
          </p>
        )}
      </Item>
    </>
  );
}

/**
 * One-time setup step for NOTIF-1: makes the reminder key pair here, on your
 * own device. Nothing is sent anywhere; you copy each half to where it goes.
 */
function ReminderKeys() {
  const [keys, setKeys] = useState<{ publicKey: string; privateJwk: string } | null>(null);
  if (!keys)
    return (
      <button
        className="btn small"
        onClick={async () => {
          const k = await newVapidKeys();
          setKeys({ publicKey: k.publicKey, privateJwk: JSON.stringify(k.privateJwk) });
        }}
      >
        Make reminder keys (setup)
      </button>
    );
  return (
    <div className="small">
      <p>Public key, for GitHub (variable VAPID_PUBLIC_KEY):</p>
      <p className="version">{keys.publicKey}</p>
      <p>Private key, for Supabase only (secret VAPID_PRIVATE_JWK). Never share it:</p>
      <p className="version">{keys.privateJwk}</p>
    </div>
  );
}

/** UX-3: "Start my morning" from the Action Button, Siri or when the alarm stops. */
function ShortcutSection() {
  const link = startLink(new URL(import.meta.env.BASE_URL, location.origin).toString());
  const [copied, setCopied] = useState(false);
  return (
    <>
      <Item title="Start my morning" desc="Opens Daybook straight into your session from the Action Button, Siri, or when your alarm stops.">
        <p className="settings-note">In the Shortcuts app, add “Open URLs” with this address:</p>
        <p className="version">{link}</p>
        <button
          className="btn small"
          onClick={async () => {
            await navigator.clipboard.writeText(link);
            setCopied(true);
          }}
        >
          {copied ? 'Copied' : 'Copy the address'}
        </button>
      </Item>
    </>
  );
}

function AppearanceSection() {
  const [theme, setTheme] = useState<Theme>(getTheme());
  return (
    <Item title="Theme" desc="Match iPhone follows your light and dark setting. Harbour Dawn is dark; Linen is light.">
      <div className="segmented segmented-full" role="radiogroup" aria-label="Theme">
        {(Object.keys(THEME_NAMES) as Theme[]).map((t) => (
          <button
            key={t}
            role="radio"
            aria-checked={theme === t}
            aria-selected={theme === t}
            onClick={() => {
              setTheme(t);
              chooseTheme(t);
            }}
          >
            {THEME_NAMES[t]}
          </button>
        ))}
      </div>
    </Item>
  );
}

function StorageSection() {
  const [persisted, setPersisted] = useState<boolean | null>(null);
  const count = useLiveQuery(() => db.entries.count(), []);
  useEffect(() => {
    void navigator.storage?.persisted?.().then(setPersisted);
  }, []);
  const standalone = window.matchMedia('(display-mode: standalone)').matches;
  return (
    <>
      <Item title="Storage" desc={`${count ?? 0} ${count === 1 ? 'entry' : 'entries'} saved on this phone.`}>
        <p className="settings-note">
          {persisted ? 'Storage is marked to keep. ' : 'iPhone may clear web-app storage after weeks unused; the server backup is the copy that counts. '}
          {standalone ? 'Running from the Home Screen.' : 'Running in the browser: add Daybook to your Home Screen for offline use and reminders.'}
        </p>
      </Item>
      <Item title="Screen changes" desc={motionStatus()} />
      <Item title="Version" desc={__APP_VERSION__} />
    </>
  );
}

/** PRM-3 / LOOP-1 (manual bridge until the P2 nightly engine): send feedback to Claude, paste new prompts back. */
function PromptsSection() {
  const counts = useLiveQuery(async () => {
    const all = await db.prompts.toArray();
    return { queued: all.filter((p) => p.status === 'queued').length, total: all.length };
  }, []);
  const [paste, setPaste] = useState('');
  const [msg, setMsg] = useState<string | null>(null);

  return (
    <>
      <Item title="Your prompts" desc={counts ? `${counts.queued} waiting, ${counts.total} in your library. Nothing is ever removed.` : ''}>
        <p className="settings-note">New prompts come from Map → Update with Claude, which plans them onto your calendar.</p>
      </Item>
      <Item title="Add your own" desc="Paste one prompt per line. They go onto the calendar after the ones already planned.">
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            try {
              const items = parsePromptText(paste);
              const r = await importPrompts(db, items, 'claude', `batch ${new Date().toISOString().slice(0, 10)}`);
              setMsg(`Added ${r.added} prompts${r.skipped ? ` (${r.skipped} already in your library)` : ''}.`);
              if (r.added) setPaste('');
            } catch (err) {
              setMsg(err instanceof Error ? err.message : String(err));
            }
          }}
        >
          <textarea className="field" rows={3} placeholder="One prompt per line" value={paste} onChange={(e) => setPaste(e.target.value)} />
          <button className="btn" disabled={!paste.trim()}>
            Add to calendar
          </button>
        </form>
        <details className="settings-more">
          <summary>Only new prompts from Claude, without a map update</summary>
          <p className="settings-note">Copies your prompt ratings and notes for Claude. Paste Claude’s list back in the box above.</p>
          <button
            className="btn small"
            onClick={async () => {
              const data = await exportFeedback(db);
              await navigator.clipboard.writeText(`${GENERATOR_INSTRUCTIONS}\n\n\`\`\`json\n${JSON.stringify(data, null, 2)}\n\`\`\``);
              setMsg('Copied. Paste it into a chat with Claude.');
            }}
          >
            Copy for Claude
          </button>
        </details>
        {msg && <p className="small">{msg}</p>}
      </Item>
    </>
  );
}
