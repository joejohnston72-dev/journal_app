import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db/schema';
import { exportSnapshot, restoreSnapshot, snapshotFileName } from '../backup/snapshot';
import { detectFile } from '../imports/detect';
import { applyReply } from '../insights/loop';
import { importPrompts, parsePromptText } from '../prompts/library';
import { shareFile } from '../insights/exchange';
import {
  applyHistory,
  historyBatches,
  historyPromptText,
  parseHistory,
  previewHistory,
  readHistoryFile,
  SOURCE_LABEL,
  undoHistory,
  type EntryIssue,
  type HistoryFile,
  type HistoryReport,
  type PreviewRow,
} from '../imports/history';
import { CLAUDE_URL, plural } from './Refresh';

const ISSUE: Record<EntryIssue, string> = {
  duplicate: 'already in Daybook',
  repeat: 'repeated in the file',
  'bad-date': 'no usable date',
  future: 'date is in the future',
  empty: 'empty',
  changed: 'wording differs from your note',
};

function range(rows: PreviewRow[]): string {
  const d = rows.map((r) => r.date).filter(Boolean).sort();
  return d.length ? `${d[0]} to ${d[d.length - 1]}` : '';
}

/**
 * One "Load a file" for everything (owner, 10 Dec 2026): Claude's refresh reply, a
 * history file, a list of prompts, or an old backup. Daybook works out which.
 * History files keep their preview → backup → import → Undo steps (IMP-1, IMP-3).
 */
export function LoadFile() {
  const [file, setFile] = useState<HistoryFile | null>(null);
  const [rows, setRows] = useState<PreviewRow[]>([]);
  const [originals, setOriginals] = useState<string[]>([]);
  const [paste, setPaste] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [report, setReport] = useState<HistoryReport | null>(null);
  const batches = useLiveQuery(() => historyBatches(db), [report, msg]);

  const fail = (e: unknown) => setMsg(e instanceof Error ? e.message : String(e));

  const copyPrompt = async () => {
    setMsg(null);
    await navigator.clipboard.writeText(historyPromptText());
    setMsg('Prompt copied. Paste it into a new Claude chat and attach your journal note.');
  };

  const load = async (text: string, orig = originals) => {
    setMsg(null);
    setReport(null);
    const kind = detectFile(text);
    if (kind !== 'history') {
      setBusy(true);
      try {
        setMsg(await loadOther(kind, text));
        setPaste('');
      } catch (e) {
        fail(e);
      } finally {
        setBusy(false);
      }
      return;
    }
    try {
      const f = parseHistory(text);
      setFile(f);
      setRows(await previewHistory(db, f, orig));
      setPaste('');
    } catch (e) {
      fail(e);
    }
  };

  const loadOriginals = async (list: FileList | null) => {
    if (!list?.length) return;
    const texts = await Promise.all([...list].map((f) => readHistoryFile(f)));
    setOriginals(texts);
    if (file) setRows(await previewHistory(db, file, texts));
  };

  const run = async () => {
    if (!file) return;
    setBusy(true);
    setMsg(null);
    try {
      const snap = await exportSnapshot(db);
      const saved = await shareFile(snapshotFileName(), JSON.stringify(snap, null, 2), 'application/json');
      if (saved === 'cancelled') {
        setMsg('Import stopped: the backup wasn’t saved. Tap Import again and save the backup file first.');
        return;
      }
      const r = await applyHistory(db, file, rows);
      setReport(r);
      setFile(null);
      setRows([]);
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  };

  const ticked = rows.filter((r) => r.include);
  const flagged = rows.filter((r) => r.issues.length);
  const live = (batches ?? []).filter((b) => !b.undoneAt).reverse();

  return (
    <div className="settings-item">
      <p className="settings-title">Load a file</p>
      <p className="settings-desc">
        Anything Claude gives you: a refresh reply, your journal history, or a list of prompts. Daybook works out which it is. Loading only ever adds.
      </p>

      {!file && (
        <>
          <label className="btn btn-primary btn-block">
            {busy ? 'Loading…' : 'Load a file'}
            <input
              type="file"
              className="visually-hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = '';
                if (f) void readHistoryFile(f).then((t) => load(t), fail);
              }}
            />
          </label>
          <textarea className="field" rows={2} placeholder="Or paste it here" value={paste} onChange={(e) => setPaste(e.target.value)} />
          <button className="btn" disabled={!paste.trim() || busy} onClick={() => void load(paste)}>
            Add what I pasted
          </button>
        </>
      )}

      {!file && (
        <details className="small">
          <summary className="muted">Bringing in your old journal?</summary>
        <ol className="refresh-list small">
          <li>
            Copy the prompt and paste it into a new Claude chat. Attach your journal note too.{' '}
            <button className="btn small" onClick={() => void copyPrompt()}>
              Copy the prompt
            </button>{' '}
            <a className="btn btn-quiet small" href={CLAUDE_URL} target="_blank" rel="noreferrer">
              Open Claude
            </a>
          </li>
          <li>Answer Claude’s questions. It then makes a file called daybook-history.json (or a few parts).</li>
          <li>Load it with Load a file above. For a file in parts, load them one at a time.</li>
        </ol>
        </details>
      )}

      {file && (
        <div role="region" aria-label="Import preview">
          <p className="small">
            {file.parts > 1 ? `Part ${file.part} of ${file.parts}. ` : ''}
            {plural(rows.length, 'entry', 'entries')}
            {range(rows) ? `, ${range(rows)}` : ''}. {plural(file.course.length, 'course prompt')} for the calendar.{' '}
            {plural(file.map.length, 'map idea')} and {plural(file.insights.length, 'insight')} to look over on Map.
          </p>
          {flagged.length > 0 && <p className="marker small">{plural(flagged.length, 'entry', 'entries')} need a look. They’re marked below.</p>}
          <label className="btn btn-quiet small">
            {originals.length ? 'Original note loaded: checking wording' : 'Optional: load your original note to check Claude kept your words'}
            <input type="file" multiple accept=".md,.txt,text/plain,text/markdown" className="visually-hidden" onChange={(e) => void loadOriginals(e.target.files)} />
          </label>
          <details open={flagged.length > 0 && flagged.length < 30}>
            <summary className="muted small">See every entry</summary>
            <ul className="import-list">
              {rows.map((r, i) => (
                <li key={r.ref}>
                  <label>
                    <input
                      type="checkbox"
                      checked={r.include}
                      disabled={r.issues.includes('bad-date') || r.issues.includes('empty')}
                      onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, include: e.target.checked } : x)))}
                    />{' '}
                    <strong>{r.date || '?'}</strong> {r.title || r.text.slice(0, 50)}{' '}
                    <span className="muted">· {SOURCE_LABEL[r.source]}</span>
                    {r.issues.length > 0 && <span className="marker"> · {r.issues.map((x) => ISSUE[x]).join(', ')}</span>}
                  </label>
                </li>
              ))}
            </ul>
          </details>
          <button className="btn btn-primary btn-block" disabled={busy || (!ticked.length && !file.course.length)} onClick={() => void run()}>
            {busy ? 'Importing…' : `Save a backup, then import ${plural(ticked.length, 'entry', 'entries')}`}
          </button>
          <button
            className="btn btn-quiet small"
            onClick={() => {
              setFile(null);
              setRows([]);
            }}
          >
            Cancel
          </button>
        </div>
      )}

      {report && (
        <ul className="refresh-list small" role="status">
          <li>{plural(report.entries, 'entry', 'entries')} added with their original dates{report.answered ? `, ${report.answered} linked to course prompts` : ''}.</li>
          <li>
            {plural(report.course, 'course prompt')} on your calendar{report.courseSkipped ? ` (${report.courseSkipped} already there)` : ''}.
          </li>
          {report.analysis && (
            <li>
              {plural(report.analysis.proposals, 'map idea')} and {plural(report.analysis.insights + (report.analysis.echoes ?? 0), 'insight')} waiting on Map.
              {report.analysis.rejected.length > 0 && ` ${report.analysis.rejected.length} left out because the quotes didn’t match your words.`}
            </li>
          )}
        </ul>
      )}

      {live.length > 0 && (
        <details className="small">
          <summary className="muted">Past imports</summary>
          <ul className="import-list">
            {live.map((b) => (
              <li key={b.id}>
                {b.label}: {plural(b.entryIds.length, 'entry', 'entries')}{' '}
                <button
                  className="btn btn-quiet small"
                  onClick={() =>
                    void undoHistory(db, b.id).then((u) =>
                      setMsg(`Undone: ${plural(u.entries, 'entry', 'entries')} moved to the bin, ${plural(u.prompts, 'prompt')} taken off the calendar.`),
                    )
                  }
                >
                  Undo
                </button>
              </li>
            ))}
          </ul>
        </details>
      )}

      {msg && <p className="small">{msg}</p>}
    </div>
  );
}

/** Everything that isn't a history file: added straight away, add-only. Returns a plain-English summary. */
async function loadOther(kind: ReturnType<typeof detectFile>, text: string): Promise<string> {
  if (kind === 'reply') {
    const r = await applyReply(db, text);
    const left = r.rejected.length ? ` ${r.rejected.length} left out because the quotes didn’t match your words.` : '';
    return `Claude’s reply added: ${plural(r.prompts, 'prompt')} on your calendar, ${plural(r.proposals, 'map idea')} and ${plural(r.insights, 'insight')} on Map.${left}`;
  }
  if (kind === 'prompts') {
    const r = await importPrompts(db, parsePromptText(text), 'claude', `batch ${new Date().toISOString().slice(0, 10)}`);
    return `Added ${plural(r.added, 'prompt')} to your calendar${r.skipped ? ` (${r.skipped} already there)` : ''}.`;
  }
  if (kind === 'backup') {
    const r = await restoreSnapshot(db, text);
    return `Backup loaded: added ${plural(r.entriesAdded, 'entry', 'entries')}, ${plural(r.promptsAdded, 'prompt')}, ${plural(r.sessionsAdded, 'session')} and ${plural(r.mapRowsAdded, 'map item')}. Nothing already here was changed.`;
  }
  throw new Error('Daybook couldn’t tell what this is. Load the file exactly as Claude gave it, or paste prompts one per line.');
}
