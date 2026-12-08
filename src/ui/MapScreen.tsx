import { useMemo, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, type Insight, type MapNode, type MapProposal, type NodeType } from '../db/schema';
import { shortDate } from '../lib/format';
import { claudeFileName, claudeFileText, readReplyFile, shareFile } from '../insights/exchange';
import { applyReply, buildRequest, getPendingRequest, entriesToAnalyse, progressCounts, setInsightStatus, type ApplyReport } from '../insights/loop';
import {
  NODE_TYPES,
  acceptProposal,
  addNode,
  confidence,
  lastSeen,
  linkNodes,
  mergeNodes,
  rejectProposal,
  renameNode,
  restoreNode,
  retireNode,
  setNote,
  typeLabel,
  unlinkNodes,
} from '../insights/map';
import { layoutGraph, type Point } from '../insights/layout';

interface Props {
  onOpenEntry: (entryId: string) => void;
}

/** Map tab (MAP-1..5, LOOP-1, PROG-4): the loop, the inbox, the map, what's emerged. */
export function MapScreen({ onOpenEntry }: Props) {
  const nodes = useLiveQuery(() => db.mapNodes.toArray(), []);
  const [view, setView] = useState<'graph' | 'list'>('graph');
  const [selected, setSelected] = useState<string | null>(null);
  if (!nodes) return <main className="screen" />;
  const active = nodes.filter((n) => n.status === 'active');
  const node = selected ? nodes.find((n) => n.id === selected) : undefined;

  return (
    <main className="screen">
      <h1>Your map</h1>
      <LoopCard />
      <Inbox nodes={nodes} />
      {active.length === 0 ? (
        <p className="muted">
          Your map grows from your own words. After a few entries, update it above and Claude will suggest the themes, values and questions it
          notices. You decide what stays.
        </p>
      ) : (
        <>
          <div className="segmented map-view-switch" role="tablist" aria-label="Map view">
            <button role="tab" aria-selected={view === 'graph'} onClick={() => setView('graph')}>
              Map
            </button>
            <button role="tab" aria-selected={view === 'list'} onClick={() => setView('list')}>
              List
            </button>
          </div>
          {view === 'graph' ? <MapGraph nodes={active} selected={selected} onSelect={setSelected} /> : <MapList nodes={active} onSelect={setSelected} />}
        </>
      )}
      <AddNode />
      <Emerged onOpenEntry={onOpenEntry} onSelectNode={setSelected} />
      <Retired nodes={nodes.filter((n) => n.status === 'retired')} onSelect={setSelected} />
      {node && <NodeSheet node={node} all={nodes} onClose={() => setSelected(null)} onSelect={setSelected} onOpenEntry={onOpenEntry} />}
    </main>
  );
}

// ---------- The loop ----------

function LoopCard() {
  const waiting = useLiveQuery(async () => (await entriesToAnalyse(db)).length, []);
  const lastRun = useLiveQuery(() => db.analysisRuns.orderBy('createdAt').last(), []);
  // A file already went to Claude (even before the app was closed): keep the way back open.
  const pending = useLiveQuery(() => getPendingRequest(db), []);
  const [stage, setStage] = useState<'idle' | 'copied'>('idle');
  const [paste, setPaste] = useState('');
  const [busy, setBusy] = useState(false);
  const [report, setReport] = useState<ApplyReport | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [showRead, setShowRead] = useState(false);

  const prepare = async () => {
    setErr(null);
    setReport(null);
    const { request } = await buildRequest(db);
    return { text: claudeFileText(request), name: claudeFileName(request.today) };
  };
  const save = async () => {
    const f = await prepare();
    const how = await shareFile(f.name, f.text);
    if (how !== 'cancelled') setStage('copied');
  };
  const copy = async () => {
    const f = await prepare();
    await navigator.clipboard.writeText(f.text);
    setStage('copied');
  };

  const apply = async (text = paste) => {
    setErr(null);
    setBusy(true);
    try {
      setReport(await applyReply(db, text));
      setPaste('');
      setStage('idle');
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

  return (
    <section className="card" aria-label="Update with Claude">
      <p className="eyebrow">Update with Claude</p>
      <p>
        {waiting === undefined
          ? ''
          : waiting === 0
            ? 'Your map is up to date with your entries. You can still plan next week’s prompts.'
            : `${waiting} ${waiting === 1 ? 'entry' : 'entries'} since your last update.`}
      </p>
      <p className="muted small">
        Save a file, drop it into Claude, then load Claude’s reply here. The reply plans your next week of prompts, adds a question back for after
        you write, and suggests map changes for you to approve. Everything you’ve written since the last update goes in the file, private entries
        included. Entries in the bin don’t.
      </p>
      <div className="row">
        <button className="btn btn-primary" onClick={() => void save()}>
          Save for Claude
        </button>
        <button className="btn btn-quiet small" onClick={() => void copy()}>
          Copy instead
        </button>
      </div>
      {(stage === 'copied' || pending) && (
        <div className="loop-back">
          <p className="small">Now give it to Claude. When it replies, load its file or paste its reply.</p>
          <label className="btn">
            Load Claude’s reply file
            <input type="file" accept=".json,.txt,.md,application/json,text/plain,text/markdown" className="visually-hidden" onChange={(e) => void load(e.target.files?.[0])} />
          </label>
          <textarea className="field" rows={3} placeholder="Or paste Claude’s reply" value={paste} onChange={(e) => setPaste(e.target.value)} />
          <button className="btn btn-primary" disabled={!paste.trim() || busy} onClick={() => void apply()}>
            {busy ? 'Checking…' : 'Add to Daybook'}
          </button>
        </div>
      )}
      {err && <p className="marker small">{err}</p>}
      {report && (
        <div className="small" role="status">
          <p>
            {report.proposals} map {report.proposals === 1 ? 'suggestion' : 'suggestions'} for you to look at, {report.insights}{' '}
            {report.insights === 1 ? 'thing' : 'things'} noticed, {report.prompts} new {report.prompts === 1 ? 'prompt' : 'prompts'} added to your
            calendar.
          </p>
          {report.rejected.length > 0 && (
            <details>
              <summary className="muted">{report.rejected.length} left out because the words didn’t match yours</summary>
              <ul className="muted">
                {report.rejected.map((r, i) => (
                  <li key={i}>{r}</li>
                ))}
              </ul>
            </details>
          )}
        </div>
      )}
      {lastRun && (
        <div className="small">
          <button className="btn btn-quiet small" onClick={() => setShowRead(!showRead)}>
            {showRead ? 'Hide' : 'What Claude read last time'}
          </button>
          {showRead && (
            <>
              <p className="muted">
                {shortDate(new Date(lastRun.createdAt).toISOString())} · {Object.keys(lastRun.entries).length} entries · analyst {lastRun.analystVersion}
              </p>
              <pre className="version">{lastRun.mapSummary}</pre>
            </>
          )}
        </div>
      )}
    </section>
  );
}

// ---------- Inbox ----------

function describe(p: MapProposal, byId: Map<string, MapNode>): string {
  const n = p.nodeId ? byId.get(p.nodeId)?.label : undefined;
  const o = p.otherNodeId ? byId.get(p.otherNodeId)?.label : undefined;
  switch (p.kind) {
    case 'add':
      return `New ${typeLabel(p.type!).toLowerCase()}: ${p.label}`;
    case 'evidence':
      return `More on “${n}”`;
    case 'link':
      return `Connect “${n}” and “${o}”`;
    case 'rename':
      return `Rename “${n}” to “${p.label}”`;
    case 'merge':
      return `Fold “${n}” into “${o}”`;
    case 'retire':
      return `Set aside “${n}”`;
  }
}

function Inbox({ nodes }: { nodes: MapNode[] }) {
  const pending = useLiveQuery(() => db.mapProposals.where('status').equals('pending').sortBy('createdAt'), []);
  const [msg, setMsg] = useState<string | null>(null);
  const byId = useMemo(() => new Map(nodes.map((n) => [n.id, n])), [nodes]);
  if (!pending?.length) return null;
  return (
    <>
      <h2>Suggestions</h2>
      <ul className="list">
        {pending.map((p) => (
          <li key={p.id} className="proposal">
            <p className="list-title">{describe(p, byId)}</p>
            {p.note && <p className="small">{p.note}</p>}
            {p.evidence.slice(0, 2).map((e, i) => (
              <blockquote key={i} className="quote small">
                “{e.quote}” <span className="muted">· {shortDate(e.date)}</span>
              </blockquote>
            ))}
            {p.reason && <p className="muted small">{p.reason}</p>}
            <div className="row">
              <button
                className="btn small"
                onClick={async () => {
                  const r = await acceptProposal(db, p.id);
                  setMsg(r.ok ? null : (r.reason ?? null));
                }}
              >
                Add to map
              </button>
              <button className="btn btn-quiet small" onClick={() => void rejectProposal(db, p.id)}>
                Not quite
              </button>
            </div>
          </li>
        ))}
      </ul>
      {msg && <p className="muted small">{msg}</p>}
    </>
  );
}

// ---------- Graph ----------

const SIZE = 420;

function MapGraph({ nodes, selected, onSelect }: { nodes: MapNode[]; selected: string | null; onSelect: (id: string) => void }) {
  const ids = nodes.map((n) => `${n.id}:${n.links.join(',')}`).join('|');
  const base = useMemo(() => {
    const edges: [string, string][] = [];
    const set = new Set(nodes.map((n) => n.id));
    for (const n of nodes) for (const l of n.links) if (set.has(l) && n.id < l) edges.push([n.id, l]);
    return { pos: layoutGraph(nodes.map((n) => ({ id: n.id, group: n.type })), edges, SIZE), edges };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ids]);
  const [moved, setMoved] = useState<Record<string, Point>>({});
  const drag = useRef<{ id: string; dx: number; dy: number; moved: boolean } | null>(null);
  const svg = useRef<SVGSVGElement>(null);
  const at = (id: string) => moved[id] ?? base.pos.get(id)!;

  const toSvg = (e: React.PointerEvent) => {
    const r = svg.current!.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * SIZE, y: ((e.clientY - r.top) / r.height) * SIZE };
  };
  const neighbours = new Set(selected ? [selected, ...(nodes.find((n) => n.id === selected)?.links ?? [])] : []);
  const now = Date.now();

  return (
    <div className="map-graph">
      <svg
        ref={svg}
        viewBox={`0 0 ${SIZE} ${SIZE}`}
        role="img"
        aria-label={`Mind map with ${nodes.length} nodes. Use the List view to browse them by type.`}
        onPointerMove={(e) => {
          const d = drag.current;
          if (!d) return;
          const p = toSvg(e);
          d.moved = true;
          setMoved((m) => ({ ...m, [d.id]: { x: Math.min(SIZE - 10, Math.max(10, p.x - d.dx)), y: Math.min(SIZE - 10, Math.max(10, p.y - d.dy)) } }));
        }}
        onPointerUp={() => {
          const d = drag.current;
          drag.current = null;
          if (d && !d.moved) onSelect(d.id);
        }}
        onPointerLeave={() => (drag.current = null)}
      >
        {base.edges.map(([a, b]) => {
          const pa = at(a);
          const pb = at(b);
          const lit = !selected || (neighbours.has(a) && neighbours.has(b));
          return <line key={`${a}-${b}`} x1={pa.x} y1={pa.y} x2={pb.x} y2={pb.y} className="map-edge" style={{ opacity: lit ? 0.6 : 0.12 }} />;
        })}
        {nodes.map((n) => {
          const p = at(n.id);
          const conf = confidence(n, now);
          const r = 9 + Math.min(9, n.evidence.length * 1.5);
          const lit = !selected || neighbours.has(n.id);
          return (
            <g
              key={n.id}
              className={`map-node t-${n.type}`}
              transform={`translate(${p.x} ${p.y})`}
              style={{ opacity: lit ? 0.35 + conf * 0.65 : 0.15 }}
              tabIndex={0}
              role="button"
              aria-label={`${typeLabel(n.type)}: ${n.label}`}
              onPointerDown={(e) => {
                try {
                  svg.current?.setPointerCapture(e.pointerId);
                } catch {
                  /* synthetic or already-released pointer: dragging still works without capture */
                }
                const q = toSvg(e);
                drag.current = { id: n.id, dx: q.x - p.x, dy: q.y - p.y, moved: false };
              }}
              onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && onSelect(n.id)}
            >
              <circle r={r} className={selected === n.id ? 'selected' : undefined} />
              <text y={r + 17} textAnchor="middle">
                {n.label.length > 20 ? `${n.label.slice(0, 19)}…` : n.label}
              </text>
            </g>
          );
        })}
      </svg>
      <ul className="map-legend small" aria-hidden="true">
        {NODE_TYPES.filter((t) => nodes.some((n) => n.type === t.type)).map((t) => (
          <li key={t.type} className={`t-${t.type}`}>
            <span className="dot" />
            {t.plural}
          </li>
        ))}
      </ul>
      <p className="muted small">Tap a node to see where it came from. Drag to tidy. Brighter means more recent evidence.</p>
    </div>
  );
}

function MapList({ nodes, onSelect }: { nodes: MapNode[]; onSelect: (id: string) => void }) {
  return (
    <>
      {NODE_TYPES.map((t) => {
        const of = nodes.filter((n) => n.type === t.type).sort((a, b) => b.evidence.length - a.evidence.length);
        if (!of.length) return null;
        return (
          <section key={t.type}>
            <h2>{t.plural}</h2>
            <ul className="list">
              {of.map((n) => (
                <li key={n.id}>
                  <button className="list-item" onClick={() => onSelect(n.id)}>
                    <p className="list-title">{n.label}</p>
                    <span className="list-meta">
                      <span>
                        {n.evidence.length} {n.evidence.length === 1 ? 'quote' : 'quotes'}
                      </span>
                      {lastSeen(n) && <span>last {shortDate(lastSeen(n)!)}</span>}
                      {n.locked ? <span>edited by you</span> : null}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </>
  );
}

// ---------- Node detail (MAP-2, MAP-3) ----------

function NodeSheet({
  node,
  all,
  onClose,
  onSelect,
  onOpenEntry,
}: {
  node: MapNode;
  all: MapNode[];
  onClose: () => void;
  onSelect: (id: string) => void;
  onOpenEntry: (id: string) => void;
}) {
  const [label, setLabel] = useState(node.label);
  const [note, setNoteText] = useState(node.note ?? '');
  const [target, setTarget] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const active = all.filter((n) => n.status === 'active' && n.id !== node.id);
  const byId = new Map(all.map((n) => [n.id, n]));
  const run = (f: () => Promise<unknown>) => () => {
    setErr(null);
    f().catch((e: unknown) => setErr(e instanceof Error ? e.message : String(e)));
  };
  const conf = confidence(node);

  return (
    <div className="editor map-sheet" role="dialog" aria-label={node.label}>
      <div className="editor-bar">
        <span className="editor-status">
          {typeLabel(node.type)} · {conf > 0.75 ? 'strong' : conf > 0.45 ? 'growing' : 'faint'}
          {node.locked ? ' · edited by you' : ''}
        </span>
        <button className="btn btn-quiet" onClick={onClose}>
          Done
        </button>
      </div>
      <div className="editor-scroll">
        <div className="editor-inner">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (label.trim() !== node.label) run(() => renameNode(db, node.id, label))();
              if ((note.trim() || null) !== node.note) run(() => setNote(db, node.id, note))();
            }}
          >
            <input className="field node-label" value={label} onChange={(e) => setLabel(e.target.value)} aria-label="Name" />
            <textarea className="field" rows={2} placeholder="A line in your own words" value={note} onChange={(e) => setNoteText(e.target.value)} />
            {(label.trim() !== node.label || (note.trim() || null) !== node.note) && <button className="btn small">Save</button>}
          </form>
          {node.mergedInto && byId.get(node.mergedInto) && (
            <p className="small">
              Folded into{' '}
              <button className="link" onClick={() => onSelect(node.mergedInto!)}>
                {byId.get(node.mergedInto)!.label}
              </button>
            </p>
          )}

          <h2>Where this came from</h2>
          {node.evidence.length === 0 && <p className="muted small">You added this yourself.</p>}
          {[...node.evidence]
            .sort((a, b) => b.date.localeCompare(a.date))
            .map((e, i) => (
              <blockquote key={i} className="quote">
                “{e.quote}”
                <button className="link small" onClick={() => onOpenEntry(e.entryId)}>
                  {shortDate(e.date)}
                </button>
              </blockquote>
            ))}

          {node.links.length > 0 && (
            <>
              <h2>Connected to</h2>
              <div className="row">
                {node.links
                  .map((l) => byId.get(l))
                  .filter((n): n is MapNode => !!n)
                  .map((n) => (
                    <span key={n.id} className="chip">
                      <button className="link" onClick={() => onSelect(n.id)}>
                        {n.label}
                      </button>
                      <button className="link muted" aria-label={`Disconnect ${n.label}`} onClick={run(() => unlinkNodes(db, node.id, n.id))}>
                        ×
                      </button>
                    </span>
                  ))}
              </div>
            </>
          )}

          <h2>Change</h2>
          <select className="field" value={target} onChange={(e) => setTarget(e.target.value)} aria-label="Another node">
            <option value="">Choose another node…</option>
            {active.map((n) => (
              <option key={n.id} value={n.id}>
                {typeLabel(n.type)}: {n.label}
              </option>
            ))}
          </select>
          <div className="row">
            <button className="btn small" disabled={!target} onClick={run(() => linkNodes(db, node.id, target))}>
              Connect
            </button>
            <button
              className="btn small"
              disabled={!target || node.status !== 'active'}
              onClick={run(async () => {
                await mergeNodes(db, node.id, target);
                onSelect(target);
              })}
            >
              Fold into it
            </button>
            {node.status === 'active' ? (
              <button className="btn btn-quiet small" onClick={run(() => retireNode(db, node.id))}>
                Set aside
              </button>
            ) : (
              <button className="btn btn-quiet small" onClick={run(() => restoreNode(db, node.id))}>
                Bring back
              </button>
            )}
          </div>
          <p className="muted small">Nothing is deleted. Set-aside nodes stay in your history and can come back.</p>
          {err && <p className="marker small">{err}</p>}

          <h2>How it changed</h2>
          <ul className="timeline small">
            {[...node.history].reverse().map((h, i) => (
              <li key={i}>
                <span className="muted">{shortDate(new Date(h.at).toISOString())}</span> {h.what}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}

// ---------- Add, emerged, retired ----------

function AddNode() {
  const [open, setOpen] = useState(false);
  const [type, setType] = useState<NodeType>('value');
  const [label, setLabel] = useState('');
  if (!open)
    return (
      <button className="btn small" onClick={() => setOpen(true)}>
        Add something yourself
      </button>
    );
  return (
    <form
      className="settings-group"
      onSubmit={async (e) => {
        e.preventDefault();
        if (!label.trim()) return;
        await addNode(db, { type, label });
        setLabel('');
        setOpen(false);
      }}
    >
      <select className="field" value={type} onChange={(e) => setType(e.target.value as NodeType)} aria-label="Type">
        {NODE_TYPES.map((t) => (
          <option key={t.type} value={t.type}>
            {t.label}
          </option>
        ))}
      </select>
      <input className="field" placeholder="A few words" value={label} onChange={(e) => setLabel(e.target.value)} />
      <div className="row">
        <button className="btn small" disabled={!label.trim()}>
          Add
        </button>
        <button type="button" className="btn btn-quiet small" onClick={() => setOpen(false)}>
          Cancel
        </button>
      </div>
    </form>
  );
}

const KIND_LABEL = { pattern: 'Pattern', shift: 'Shift', question: 'Open question', idea: 'Your idea', echo: 'Echo' } as const;

function Emerged({ onOpenEntry, onSelectNode }: { onOpenEntry: (id: string) => void; onSelectNode: (id: string) => void }) {
  const insights = useLiveQuery(async () => (await db.insights.orderBy('createdAt').reverse().toArray()).filter((i) => i.status !== 'dismissed'), []);
  const counts = useLiveQuery(() => progressCounts(db), []);
  if (!insights?.length) return null;
  return (
    <>
      <h2>What’s emerged</h2>
      {counts && (
        <p className="muted small">
          {counts.insights} {counts.insights === 1 ? 'insight' : 'insights'}, {counts.ideas} {counts.ideas === 1 ? 'idea' : 'ideas'} of your own,{' '}
          {counts.nodes} things on your map.
        </p>
      )}
      <ul className="list">
        {insights.map((i) =>
          i.kind === 'echo' && i.echo ? (
            <EchoCard key={i.id} insight={i} onOpenEntry={onOpenEntry} />
          ) : (
          <li key={i.id} className="proposal">
            <p className="eyebrow">
              {KIND_LABEL[i.kind]} · {shortDate(new Date(i.createdAt).toISOString())}
            </p>
            <p className="list-title">{i.text}</p>
            {i.evidence.slice(0, 2).map((e, k) => (
              <blockquote key={k} className="quote small">
                “{e.quote}”
                <button className="link small" onClick={() => onOpenEntry(e.entryId)}>
                  {shortDate(e.date)}
                </button>
              </blockquote>
            ))}
            <div className="row">
              {i.nodeIds.slice(0, 3).map((n) => (
                <NodeChip key={n} id={n} onSelect={onSelectNode} />
              ))}
              <button className="btn btn-quiet small" onClick={() => void setInsightStatus(db, i.id, 'dismissed')}>
                Hide
              </button>
            </div>
          </li>
          ),
        )}
      </ul>
    </>
  );
}

/**
 * ECHO-2: a framework or thinker your words echo. Explore takes it to Claude
 * with a ready-made question (no API: it opens claude.ai with the question in).
 * Mine logs it as your own idea, with the echo kept as prior art. Dismiss hides it.
 */
export function exploreQuestion(i: Pick<Insight, 'echo' | 'evidence'>): string {
  const q = i.evidence[0]?.quote;
  return `I wrote this in my journal: "${q}". You said it echoes ${i.echo!.name} (${i.echo!.summary}). Help me explore it: what's the core idea, where do I agree or differ, and one thing to read next. Keep it short.`;
}

function EchoCard({ insight: i, onOpenEntry }: { insight: Insight; onOpenEntry: (id: string) => void }) {
  const e = i.echo!;
  const mine = i.status === 'mine';
  return (
    <li className="proposal echo-card">
      <p className="eyebrow">
        Echo · {e.confidence} confidence · {shortDate(new Date(i.createdAt).toISOString())}
      </p>
      <p className="list-title">{e.name}</p>
      <p className="small">{e.summary}</p>
      {i.evidence.slice(0, 1).map((ev, k) => (
        <blockquote key={k} className="quote small">
          You wrote: “{ev.quote}”
          <button className="link small" onClick={() => onOpenEntry(ev.entryId)}>
            {shortDate(ev.date)}
          </button>
        </blockquote>
      ))}
      {e.why && <p className="muted small">{e.why}</p>}
      {e.sources.length > 0 && (
        <ul className="echo-sources small">
          {e.sources.map((s) => (
            <li key={s.url}>
              <a href={s.url} target="_blank" rel="noreferrer">
                {s.title}
              </a>
            </li>
          ))}
        </ul>
      )}
      {mine ? (
        <p className="small">Logged as your own idea. The echo is kept as prior art.</p>
      ) : (
        <div className="row">
          <a className="btn small" href={`https://claude.ai/new?q=${encodeURIComponent(exploreQuestion(i))}`} target="_blank" rel="noreferrer">
            Explore
          </a>
          <button className="btn small" onClick={() => void setInsightStatus(db, i.id, 'mine')}>
            Mine
          </button>
          <button className="btn btn-quiet small" onClick={() => void setInsightStatus(db, i.id, 'dismissed')}>
            Dismiss
          </button>
        </div>
      )}
    </li>
  );
}

function NodeChip({ id, onSelect }: { id: string; onSelect: (id: string) => void }) {
  const n = useLiveQuery(() => db.mapNodes.get(id), [id]);
  if (!n) return null;
  return (
    <button className="chip link small" onClick={() => onSelect(id)}>
      {n.label}
    </button>
  );
}

function Retired({ nodes, onSelect }: { nodes: MapNode[]; onSelect: (id: string) => void }) {
  const [open, setOpen] = useState(false);
  if (!nodes.length) return null;
  return (
    <>
      <button className="btn btn-quiet small" onClick={() => setOpen(!open)}>
        {open ? 'Hide set aside' : `Set aside (${nodes.length})`}
      </button>
      {open && (
        <ul className="list">
          {nodes.map((n) => (
            <li key={n.id}>
              <button className="list-item" onClick={() => onSelect(n.id)}>
                <p className="list-title muted">{n.label}</p>
                <span className="list-meta">{typeLabel(n.type)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
