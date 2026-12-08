import { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db/schema';
import { claudeFileName, claudeFileText, readReplyFile, shareFile } from '../insights/exchange';
import { applyReply, buildRequest, getPendingRequest, type ApplyReport } from '../insights/loop';
import { loopStatus } from '../insights/due';
import { Inbox } from './MapScreen';

/** Where Claude opens. On iPhone this opens the Claude app if it's installed. */
export const CLAUDE_URL = 'https://claude.ai/new';

export type RefreshStep = 'save' | 'send' | 'load' | 'review' | 'done';
const NUMBERED: RefreshStep[] = ['save', 'send', 'load', 'review'];

/** A file already went to Claude: pick up at "bring the reply back". */
export function firstStep(pending: boolean): RefreshStep {
  return pending ? 'load' : 'save';
}

/** After the reply is added: map suggestions need a yes or no, otherwise straight to done. */
export function afterLoad(report: Pick<ApplyReport, 'proposals'>): RefreshStep {
  return report.proposals > 0 ? 'review' : 'done';
}

export function plural(n: number, one: string, many = `${one}s`): string {
  return `${n} ${n === 1 ? one : many}`;
}

/**
 * LOOP-1, PRM-1: "Refresh with Claude", one step at a time (owner, 8 Dec 2026).
 * Save a file, give it to Claude, bring the reply back, look over the map
 * suggestions, done. Opened from Today's notice, Map or Settings.
 */
export function Refresh({ onClose, start }: { onClose: () => void; start?: RefreshStep }) {
  const [step, setStep] = useState<RefreshStep | null>(start ?? null);
  const [paste, setPaste] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [report, setReport] = useState<ApplyReport | null>(null);
  const status = useLiveQuery(() => loopStatus(db, new Date()), [report]);

  useEffect(() => {
    void getPendingRequest(db).then((p) => setStep((s) => s ?? firstStep(Boolean(p))));
  }, []);

  const make = async () => {
    setErr(null);
    const { request } = await buildRequest(db);
    return { text: claudeFileText(request), name: claudeFileName(request.today) };
  };
  const save = async () => {
    const f = await make();
    if ((await shareFile(f.name, f.text)) !== 'cancelled') setStep('send');
  };
  const copy = async () => {
    const f = await make();
    await navigator.clipboard.writeText(f.text);
    setStep('send');
  };
  const apply = async (text: string) => {
    setErr(null);
    setBusy(true);
    try {
      const r = await applyReply(db, text);
      setReport(r);
      setPaste('');
      setStep(afterLoad(r));
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };
  const load = async (f: File | undefined) => {
    if (!f) return;
    try {
      await apply(await readReplyFile(f));
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    }
  };

  const n = step ? NUMBERED.indexOf(step) : -1;
  const until = status?.plannedUntil
    ? new Date(status.plannedUntil + 'T12:00').toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })
    : null;

  return (
    <div className="editor refresh" role="dialog" aria-label="Refresh with Claude">
      <div className="editor-bar">
        <button className="btn btn-quiet" onClick={onClose}>
          {step === 'done' ? 'Done' : 'Close'}
        </button>
        {n >= 0 && (
          <p className="muted small" aria-live="polite">
            Step {n + 1} of {NUMBERED.length}
          </p>
        )}
      </div>
      {n >= 0 && (
        <ol className="refresh-dots" aria-hidden="true">
          {NUMBERED.map((s, i) => (
            <li key={s} data-on={i <= n || undefined} />
          ))}
        </ol>
      )}

      <div className="refresh-body">
        {step === 'save' && (
          <>
            <h1>Save a file for Claude</h1>
            <p>
              It holds everything you’ve written since the last refresh, how your prompts went, and the instructions for Claude. You won’t need
              to type anything.
            </p>
            <p className="muted small">Private entries go in too. Entries in the bin don’t.</p>
            <div className="refresh-foot">
              <button className="btn btn-primary btn-block" onClick={() => void save()}>
                Save the file
              </button>
              <button className="btn btn-quiet small" onClick={() => void copy()}>
                Copy it as text instead
              </button>
            </div>
          </>
        )}

        {step === 'send' && (
          <>
            <h1>Give it to Claude</h1>
            <ol className="refresh-list">
              <li>Open Claude and start a new chat.</li>
              <li>Attach the file (or paste the text) and send it.</li>
              <li>Claude replies with a file called daybook-reply.json. Save it to Files, or copy the reply.</li>
            </ol>
            <div className="refresh-foot">
              <a className="btn btn-block" href={CLAUDE_URL} target="_blank" rel="noreferrer">
                Open Claude
              </a>
              <button className="btn btn-primary btn-block" onClick={() => setStep('load')}>
                Claude has replied
              </button>
              <button className="btn btn-quiet small" onClick={() => setStep('save')}>
                Back
              </button>
            </div>
          </>
        )}

        {step === 'load' && (
          <>
            <h1>Bring Claude’s reply back</h1>
            <p>Load the file Claude made, or paste its reply. Daybook checks every quote against your own words before adding anything.</p>
            <div className="refresh-foot">
              <label className="btn btn-primary btn-block">
                {busy ? 'Checking…' : 'Load the reply file'}
                <input
                  type="file"
                  accept=".json,.txt,.md,application/json,text/plain,text/markdown"
                  className="visually-hidden"
                  onChange={(e) => void load(e.target.files?.[0])}
                />
              </label>
              <textarea className="field" rows={3} placeholder="Or paste Claude’s reply here" value={paste} onChange={(e) => setPaste(e.target.value)} />
              <button className="btn btn-block" disabled={!paste.trim() || busy} onClick={() => void apply(paste)}>
                Add the pasted reply
              </button>
              <button className="btn btn-quiet small" onClick={() => setStep('send')}>
                Back
              </button>
            </div>
          </>
        )}

        {step === 'review' && report && (
          <>
            <h1>Look over the map suggestions</h1>
            <p>Claude suggested {plural(report.proposals, 'change')} to your map. Keep what fits, let go of what doesn’t. You can also leave them for later on Map.</p>
            <ReviewList />
            <div className="refresh-foot">
              <button className="btn btn-primary btn-block" onClick={() => setStep('done')}>
                Finish
              </button>
            </div>
          </>
        )}

        {step === 'done' && report && (
          <>
            <h1>You’re refreshed</h1>
            <ul className="refresh-list" role="status">
              <li>{plural(report.prompts, 'new prompt')} on your calendar{until ? `, planned until ${until}` : ''}.</li>
              {report.insights > 0 && <li>{plural(report.insights, 'thing')} Claude noticed, on Map.</li>}
              {report.proposals > 0 && <li>{plural(report.proposals, 'map suggestion')} looked at or waiting on Map.</li>}
            </ul>
            {report.rejected.length > 0 && (
              <details className="small">
                <summary className="muted">{report.rejected.length} left out because the words didn’t match yours</summary>
                <ul className="muted">
                  {report.rejected.map((r, i) => (
                    <li key={i}>{r}</li>
                  ))}
                </ul>
              </details>
            )}
            <div className="refresh-foot">
              <button className="btn btn-primary btn-block" onClick={onClose}>
                Back to Daybook
              </button>
            </div>
          </>
        )}

        {err && <p className="marker small">{err}</p>}
      </div>
    </div>
  );
}

function ReviewList() {
  const nodes = useLiveQuery(() => db.mapNodes.toArray(), []);
  return nodes ? <Inbox nodes={nodes} /> : null;
}
