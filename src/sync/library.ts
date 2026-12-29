import type { JournalDB } from '../db/schema';
import { NetworkError } from './remote';

/**
 * DATA-3 / DATA-6: everything that isn't an entry also lives in the cloud, so a
 * reinstall or a new phone gets it all back on sign-in (owner, 10 Dec 2026).
 * Covers prompts, sessions, the map, insights, analysis runs, entry stamps,
 * import history and settings. Entries and revisions sync through engine.ts.
 *
 * Restore only adds what is missing on this phone; it never overwrites.
 * There is no delete: the server keeps every row it has been sent.
 */

export interface LibraryRow {
  kind: string;
  id: string;
  data: unknown;
}

export interface LibraryRemote {
  putRows(rows: LibraryRow[]): Promise<void>;
  allRows(): Promise<LibraryRow[]>;
}

export type SettingsStore = Pick<Storage, 'getItem' | 'setItem'>;

export const LIBRARY_TABLES = ['prompts', 'sessions', 'mapNodes', 'mapProposals', 'insights', 'analysisRuns'] as const;
/** Kept meta keys. Device-specific ones (deviceId, pullCursor, lastSyncAt) stay on the phone. */
export const SYNCED_META = ['imports.batches'] as const;
/** Settings saved in localStorage. */
export const SYNCED_SETTINGS = [
  'daybook.theme',
  'daybook.sitMinutes',
  'daybook.checkIn',
  'daybook.sound',
  'daybook.sessionLength',
  'daybook.reminderTime',
  'daybook.mapView',
  'journalView',
] as const;

const PUSHED_KEY = 'library.pushed';
const CHUNK = 200;

/** Small, stable fingerprint so unchanged rows aren't sent again. */
function fingerprint(s: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(36) + ':' + s.length;
}

export async function collectLibrary(db: JournalDB, settings?: SettingsStore): Promise<LibraryRow[]> {
  const rows: LibraryRow[] = [];
  for (const t of LIBRARY_TABLES) {
    for (const r of (await db.table(t).toArray()) as { id: string }[]) rows.push({ kind: t, id: r.id, data: r });
  }
  await db.entries.each((e) => {
    if (e.stamp) rows.push({ kind: 'stamp', id: e.id, data: e.stamp });
  });
  for (const k of SYNCED_META) {
    const m = await db.meta.get(k);
    if (m) rows.push({ kind: 'meta', id: k, data: m.value });
  }
  for (const k of SYNCED_SETTINGS) {
    let v: string | null = null;
    try {
      v = settings?.getItem(k) ?? null;
    } catch {
      /* storage blocked */
    }
    if (v !== null) rows.push({ kind: 'setting', id: k, data: v });
  }
  return rows;
}

/** Sends new and changed rows. Returns how many were sent. */
export async function pushLibrary(db: JournalDB, remote: LibraryRemote, settings?: SettingsStore): Promise<number> {
  const rows = await collectLibrary(db, settings);
  const stored = (await db.meta.get(PUSHED_KEY))?.value;
  const pushed: Record<string, string> = stored && typeof stored === 'object' ? { ...(stored as Record<string, string>) } : {};
  const changed: LibraryRow[] = [];
  const marks: [string, string][] = [];
  for (const r of rows) {
    const key = `${r.kind}/${r.id}`;
    const fp = fingerprint(JSON.stringify(r.data));
    if (pushed[key] !== fp) {
      changed.push(r);
      marks.push([key, fp]);
    }
  }
  for (let i = 0; i < changed.length; i += CHUNK) {
    await remote.putRows(changed.slice(i, i + CHUNK));
    for (const [k, fp] of marks.slice(i, i + CHUNK)) pushed[k] = fp;
    await db.meta.put({ key: PUSHED_KEY, value: pushed });
  }
  return changed.length;
}

export interface LibraryRestoreReport {
  rowsAdded: number;
  stampsAdded: number;
  settingsAdded: number;
}

/** Adds every cloud row this phone is missing. Never changes a row already here. */
export async function restoreLibrary(db: JournalDB, remote: LibraryRemote, settings?: SettingsStore): Promise<LibraryRestoreReport> {
  const rows = await remote.allRows();
  const report: LibraryRestoreReport = { rowsAdded: 0, stampsAdded: 0, settingsAdded: 0 };
  const by = (kind: string) => rows.filter((r) => r.kind === kind);
  const tables = [db.entries, db.meta, ...LIBRARY_TABLES.map((t) => db.table(t))];
  await db.transaction('rw', tables, async () => {
    for (const t of LIBRARY_TABLES) {
      const table = db.table(t);
      const have = new Set(await table.toCollection().primaryKeys());
      const add = by(t)
        .filter((r) => !have.has(r.id) && r.data && typeof r.data === 'object')
        .map((r) => r.data);
      await table.bulkAdd(add);
      report.rowsAdded += add.length;
    }
    for (const r of by('stamp')) {
      const e = await db.entries.get(r.id);
      if (e && !e.stamp && r.data && typeof r.data === 'object') {
        await db.entries.update(r.id, { stamp: r.data as NonNullable<typeof e.stamp> });
        report.stampsAdded++;
      }
    }
    for (const r of by('meta')) {
      if (!(SYNCED_META as readonly string[]).includes(r.id)) continue;
      if (!(await db.meta.get(r.id))) {
        await db.meta.add({ key: r.id, value: r.data });
        report.rowsAdded++;
      }
    }
  });
  for (const r of by('setting')) {
    if (!(SYNCED_SETTINGS as readonly string[]).includes(r.id) || typeof r.data !== 'string') continue;
    try {
      if (settings && settings.getItem(r.id) === null) {
        settings.setItem(r.id, r.data);
        report.settingsAdded++;
      }
    } catch {
      /* storage blocked */
    }
  }
  return report;
}

/** In-memory server for tests: the executable spec for the library_rows table. */
export class MemoryLibraryRemote implements LibraryRemote {
  rows = new Map<string, LibraryRow>();
  offline = false;
  async putRows(rows: LibraryRow[]): Promise<void> {
    if (this.offline) throw new NetworkError('offline');
    for (const r of rows) this.rows.set(`${r.kind}/${r.id}`, structuredClone(r));
  }
  async allRows(): Promise<LibraryRow[]> {
    if (this.offline) throw new NetworkError('offline');
    return [...this.rows.values()].map((r) => structuredClone(r));
  }
}
