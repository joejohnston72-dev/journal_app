import { useEffect, useState } from 'react';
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

export function Settings() {
  return (
    <main className="screen">
      <h1>Settings</h1>
      <SyncSection />
      <PromptsSection />
      <BackupSection />
      <NotificationSection />
      <ShortcutSection />
      <AppearanceSection />
      <StorageSection />
    </main>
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
      <h2>Server backup</h2>
      <div className="settings-group">
        {s.status === 'local-only' && (
          <p>Server backup is not set up yet, so your writing is saved on this phone only. Download a backup file below until it is.</p>
        )}
        {s.status === 'signed-out' && (
          <>
            <p>Sign in once on this phone to back up to your server. Use the email and password of the account you created in Supabase.</p>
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
            <p>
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
      </div>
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
      <h2>Backup file</h2>
      <div className="settings-group">
        <p>A complete copy of every entry and every version, as a JSON file you keep. Save it to Files or your password manager.</p>
        <div className="row">
          <button className="btn" onClick={() => void download()}>
            Download backup
          </button>
          <label className="btn btn-quiet">
            Restore from file
            <input type="file" accept="application/json,.json" hidden onChange={(e) => void restore(e.target.files?.[0])} />
          </label>
        </div>
        <p className="muted small">Restoring only adds what is missing. It never overwrites anything on this phone.</p>
        {msg && <p className="small">{msg}</p>}
      </div>
    </>
  );
}

function NotificationSection() {
  const supported = 'Notification' in window && 'serviceWorker' in navigator;
  const [perm, setPerm] = useState(supported ? Notification.permission : 'denied');

  const test = async () => {
    const p = await Notification.requestPermission();
    setPerm(p);
    if (p !== 'granted') return;
    const reg = await navigator.serviceWorker.ready;
    await reg.showNotification('Good morning', {
      body: 'This is how your daily reminder will look.',
      icon: `${import.meta.env.BASE_URL}icons/icon-192.png`,
      tag: 'test',
    });
  };

  return (
    <>
      <h2>Reminders</h2>
      <div className="settings-group">
        {!supported ? (
          <p>On iPhone, reminders work once the app is on your Home Screen: Share, then Add to Home Screen.</p>
        ) : (
          <>
            <p>One gentle reminder a day, no badges. Scheduling arrives in the next phase; check your phone shows notifications from the app.</p>
            <button className="btn" onClick={() => void test()}>
              Send a test notification
            </button>
            {perm === 'denied' && <p className="muted small">Notifications are off for this app in iPhone Settings.</p>}
          </>
        )}
      </div>
    </>
  );
}

/** UX-3: "Start my morning" from the Action Button, Siri or when the alarm stops. */
function ShortcutSection() {
  const link = startLink(new URL(import.meta.env.BASE_URL, location.origin).toString());
  const [copied, setCopied] = useState(false);
  return (
    <>
      <h2>Start my morning</h2>
      <div className="settings-group small">
        <p>A Shortcut can open Daybook straight into your session, from the Action Button, Siri, or when your alarm stops. In Shortcuts, add “Open URLs” with this address:</p>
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
      </div>
    </>
  );
}

function AppearanceSection() {
  const [theme, setTheme] = useState<Theme>(getTheme());
  return (
    <>
      <h2>Appearance</h2>
      <div className="settings-group">
        <select
          className="field"
          value={theme}
          aria-label="Theme"
          onChange={(e) => {
            const t = e.target.value as Theme;
            setTheme(t);
            chooseTheme(t);
          }}
        >
          {(Object.keys(THEME_NAMES) as Theme[]).map((t) => (
            <option key={t} value={t}>
              {THEME_NAMES[t]}
            </option>
          ))}
        </select>
      </div>
    </>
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
      <h2>This phone</h2>
      <div className="settings-group small">
        <p>{count ?? 0} entries stored here.</p>
        <p>
          {standalone ? 'Running from the Home Screen.' : 'Running in the browser. Add to Home Screen for offline use and reminders.'}{' '}
          {persisted ? 'Storage is marked persistent.' : 'iPhone may clear browser storage after weeks unused; the server copy is the one that counts.'}
        </p>
        <p>{motionStatus()}</p>
        <p className="muted">Version {__APP_VERSION__}</p>
      </div>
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
      <h2>Prompts</h2>
      <div className="settings-group">
        <p>
          {counts ? `${counts.queued} prompts waiting, ${counts.total} in your library.` : ''} Nothing is ever removed from the library.
        </p>
        <p className="muted small">
          New prompts usually come from updating your map (Map tab): Claude reads your entries and plans prompts that follow your threads. Use
          this when you only want a fresh batch of prompts, or to add your own: copy your feedback, paste it into Claude, then paste the new
          prompts below. They go onto the calendar after the ones already planned.
        </p>
        <div className="row">
          <button
            className="btn"
            onClick={async () => {
              const data = await exportFeedback(db);
              await navigator.clipboard.writeText(`${GENERATOR_INSTRUCTIONS}\n\n\`\`\`json\n${JSON.stringify(data, null, 2)}\n\`\`\``);
              setMsg('Copied. Paste it into a chat with Claude.');
            }}
          >
            Copy feedback for Claude
          </button>
        </div>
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
          <textarea className="field" rows={4} placeholder="Paste new prompts: one per line, or Claude’s JSON" value={paste} onChange={(e) => setPaste(e.target.value)} />
          <button className="btn" disabled={!paste.trim()}>
            Add to queue
          </button>
        </form>
        {msg && <p className="muted small">{msg}</p>}
      </div>
    </>
  );
}
