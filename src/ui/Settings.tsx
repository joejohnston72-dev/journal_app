import { useEffect, useState, type ReactNode } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db/schema';
import { exportSnapshot, restoreSnapshot, snapshotFileName } from '../backup/snapshot';
import { sendPasswordLink, signIn, signOut, syncNow, useSyncState } from '../sync/controller';
import { timeAgo } from '../lib/format';
import { chooseTheme, getTheme, THEME_NAMES, type Theme } from '../lib/theme';
import { importPrompts, parsePromptText } from '../prompts/library';
import { loopStatus } from '../insights/due';
import { motionStatus } from './motion';
import { HistoryImport } from './HistoryImport';
import { reminderOn, reminderReadiness, savedReminderTime, setReminder, turnReminderOff } from '../notify/reminder';

/**
 * Settings, grouped by what you're trying to do (owner asked for clearer, 8 Dec 2026).
 * Each item: a title, one plain line on what it does, then its controls.
 */
export function Settings({ onRefresh }: { onRefresh: () => void }) {
  return (
    <main className="screen settings">
      <h1>Settings</h1>
      <Group title="You">
        <AccountSection />
        <NotificationSection />
      </Group>
      <Group title="Keeping your writing safe">
        <BackupSection />
      </Group>
      <Group title="Claude and your prompts">
        <PromptsSection onRefresh={onRefresh} />
        <HistoryImport />
      </Group>
      <Group title="This phone">
        <AppearanceSection />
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

/** One account, one login: your email and password (owner, 8 Dec 2026). */
function AccountSection() {
  const s = useSyncState();
  const unsynced = useLiveQuery(() => db.entries.where('dirty').equals(1).count(), []);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [forgot, setForgot] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const run = async (fn: () => Promise<void>) => {
    setMsg(null);
    setBusy(true);
    try {
      await fn();
    } catch (err) {
      setMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  if (s.status === 'local-only')
    return <Item title="Your account" desc="Not available in this version, so your writing stays on this phone. Use a backup file below." />;

  if (s.status === 'signed-out')
    return (
      <Item title="Your account" desc="Sign in with your email and password. It backs up your writing and sends your morning reminder.">
        {!forgot ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void run(() => signIn(email.trim(), password));
            }}
          >
            <input className="field" type="email" autoComplete="username" placeholder="Your email" value={email} onChange={(e) => setEmail(e.target.value)} required />
            <input className="field" type="password" autoComplete="current-password" placeholder="Password" value={password} onChange={(e) => setPassword(e.target.value)} required />
            <div className="row">
              <button className="btn btn-primary" disabled={busy}>
                {busy ? 'Signing in…' : 'Sign in'}
              </button>
              <button type="button" className="btn btn-quiet small" onClick={() => (setForgot(true), setMsg(null))}>
                Forgot or never set a password?
              </button>
            </div>
          </form>
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void run(async () => {
                await sendPasswordLink(email.trim(), new URL(import.meta.env.BASE_URL, location.origin).toString());
                setMsg('Sent. Open the email and tap the link, choose a password there, then come back here and sign in.');
              });
            }}
          >
            <p className="settings-note">We’ll email you a link to choose a password.</p>
            <input className="field" type="email" autoComplete="email" placeholder="Your email" value={email} onChange={(e) => setEmail(e.target.value)} required />
            <div className="row">
              <button className="btn btn-primary" disabled={busy}>
                {busy ? 'Sending…' : 'Email me the link'}
              </button>
              <button type="button" className="btn btn-quiet small" onClick={() => (setForgot(false), setMsg(null))}>
                Back to sign in
              </button>
            </div>
          </form>
        )}
        {msg && <p className="small">{msg}</p>}
      </Item>
    );

  return (
    <Item
      title="Your account"
      desc={`Signed in as ${s.email}. ${unsynced ? `${unsynced} ${unsynced === 1 ? 'entry is' : 'entries are'} waiting to back up.` : `Everything is backed up (${timeAgo(s.lastSyncAt)}).`}`}
    >
      {s.status === 'offline' && <p className="settings-note">Offline. Writing still saves here and backs up when you reconnect.</p>}
      {s.status === 'error' && <p className="marker small">Backup paused: {s.error}. Your writing is safe on this phone.</p>}
      <div className="row">
        <button className="btn small" disabled={s.status === 'syncing'} onClick={() => void syncNow()}>
          {s.status === 'syncing' ? 'Backing up…' : 'Back up now'}
        </button>
        <button className="btn btn-quiet small" onClick={() => void signOut()}>
          Sign out
        </button>
      </div>
    </Item>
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
      setMsg(
        `Restored ${r.entriesAdded} entries, ${r.revisionsAdded} versions, ${r.promptsAdded} prompts, ${r.sessionsAdded} sessions and ${r.mapRowsAdded} map and insight items. ${r.entriesSkipped} entries already here were left untouched.`,
      );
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

/** NOTIF-1: one switch and a time. Everything technical lives on the server. */
function NotificationSection() {
  const sync = useSyncState();
  const readiness = reminderReadiness(sync.email !== null);
  const [time, setTime] = useState(savedReminderTime);
  const [on, setOn] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  useEffect(() => {
    if (readiness === 'ready') void reminderOn().then(setOn);
  }, [readiness]);

  const apply = async (next: boolean, t = time) => {
    setMsg(null);
    setBusy(true);
    try {
      if (next) await setReminder(t);
      else await turnReminderOff();
      setOn(next);
    } catch (e) {
      setMsg(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const hint =
    readiness === 'no-push'
      ? 'Add Daybook to your Home Screen first (Share, then Add to Home Screen), and open it from there.'
      : readiness === 'signed-out'
        ? 'Sign in under Your account first.'
        : readiness === 'no-server'
          ? 'Not available in this version.'
          : null;

  return (
    <Item title="Morning reminder" desc="One gentle notification a day, at your time. No badges, no evening check-ins.">
      <div className="settings-row">
        <label className="switch">
          <input type="checkbox" role="switch" checked={on} disabled={readiness !== 'ready' || busy} onChange={(e) => void apply(e.target.checked)} />
          <span aria-hidden="true" />
          <span className="visually-hidden">Morning reminder</span>
        </label>
        <input
          className="field field-inline"
          type="time"
          aria-label="Reminder time"
          value={time}
          disabled={readiness !== 'ready'}
          onChange={(e) => {
            setTime(e.target.value);
            if (on && e.target.value) void apply(true, e.target.value);
          }}
        />
      </div>
      {hint && <p className="settings-note">{hint}</p>}
      {msg && <p className="marker small">{msg}</p>}
    </Item>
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

/** LOOP-1, PRM-1: where prompts stand, and the way into Refresh with Claude (owner, 8 Dec 2026). */
function PromptsSection({ onRefresh }: { onRefresh: () => void }) {
  const status = useLiveQuery(() => loopStatus(db, new Date()), []);
  const [paste, setPaste] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const until = status?.plannedUntil
    ? new Date(status.plannedUntil + 'T12:00').toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })
    : null;

  return (
    <>
      <Item
        title="Refresh with Claude"
        desc="Claude reads what you’ve written, plans your next prompts and suggests changes to your map. A few steps, about two minutes."
      >
        <p className="settings-note">
          {status ? (until ? `Prompts planned until ${until}.` : 'No prompts planned yet.') : ''}
          {status && status.waiting > 0 ? ` ${status.waiting} new ${status.waiting === 1 ? 'entry' : 'entries'} since the last refresh.` : ''}
        </p>
        <button className="btn btn-primary" onClick={onRefresh}>
          Start
        </button>
      </Item>
      <Item title="Add your own prompts" desc="One per line. They go onto the calendar after the ones already planned.">
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            try {
              const r = await importPrompts(db, parsePromptText(paste), 'claude', `batch ${new Date().toISOString().slice(0, 10)}`);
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
        {msg && <p className="small">{msg}</p>}
      </Item>
    </>
  );
}
