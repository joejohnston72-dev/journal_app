import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, type Insight, type MapNode, type MapProposal, type NodeType } from '../db/schema';
import { shortDate } from '../lib/format';
import { getPendingRequest, entriesToAnalyse, progressCounts, setInsightStatus } from '../insights/loop';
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
import { MapCanvas } from './MapCanvas';
import { relations } from '../insights/related';
import type { Relation } from '../insights/layout';

interface Props {
  onOpenEntry: (entryId: string) => void;
  /** Opens the step-by-step Refresh with Claude. */
  onRefresh: () => void;
}

/**
 * Map tab (MAP-1..5, LOOP-1, PROG-4). The map is the screen: full height,
 * zoom and move it, tap a thing to focus it and see what's emerged around it.
 * The List view holds everything as text, with suggestions and Claude.
 */
export function MapScreen({ onOpenEntry, onRefresh }: Props) {
  const nodes = useLiveQuery(() => db.mapNodes.toArray(), []);
  const insights = useLiveQuery(() => db.insights.toArray(), []);
  const pendingCount = useLiveQuery(() => db.mapProposals.where('status').equals('pending').count(), []);
  const waitingReply = useLiveQuery(async () => !!(await getPendingRequest(db)), []);
  const [view, setViewNow] = useState<'network' | 'groups' | 'list'>(() => {
    const v = globalThis.localStorage?.getItem('daybook.mapView');
    return v === 'groups' || v === 'list' ? v : 'network';
  });
  const setView = (v: 'network' | 'groups' | 'list') => {
    setViewNow(v);
    try {
      localStorage.setItem('daybook.mapView', v);
    } catch {
      /* private mode: just don't remember */
    }
  };
  const [focused, setFocused] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [sheetH, setSheetH] = useState(0);
  if (!nodes) return <main className="screen" />;
  const active = nodes.filter((n) => n.status === 'active');
  const related = relations(active, insights ?? []);
  const focusNode = focused ? active.find((n) => n.id === focused) : undefined;
  const editNode = editing ? nodes.find((n) => n.id === editing) : undefined;
  const sheet = editNode && (
    <NodeSheet node={editNode} all={nodes} onClose={() => setEditing(null)} onSelect={setEditing} onOpenEntry={onOpenEntry} />
  );
  const switcher = (
    <div className="segmented map-view-switch" role="tablist" aria-label="Map view">
      <button role="tab" aria-selected={view === 'network'} onClick={() => setView('network')}>
        Network
      </button>
      <button role="tab" aria-selected={view === 'groups'} onClick={() => setView('groups')}>
        Groups
      </button>
      <button role="tab" aria-selected={view === 'list'} onClick={() => setView('list')}>
        List
      </button>
    </div>
  );

  if (view !== 'list' && active.length > 0)
    return (
      <main className="map-full">
        <MapCanvas mode={view} related={related} nodes={active} selected={focusNode?.id ?? null} onSelect={setFocused} sheetHeight={focusNode ? sheetH : 0} />
        <header className="map-top">
          <div className="map-top-row">
            <h1>Your map</h1>
            {switcher}
          </div>
          <div className="map-top-row small">
            <button className="btn btn-quiet small" onClick={onRefresh}>
              {waitingReply ? 'Bring Claude’s reply back' : 'Refresh with Claude'}
            </button>
            {!!pendingCount && (
              <button className="btn btn-quiet small" onClick={() => setView('list')}>
                {pendingCount} {pendingCount === 1 ? 'suggestion' : 'suggestions'} to look at
              </button>
            )}
          </div>
        </header>
        {focusNode && (
          <NodeFocus
            key={focusNode.id}
            node={focusNode}
            all={nodes}
            related={related}
            onClose={() => setFocused(null)}
            onFocus={setFocused}
            onEdit={() => setEditing(focusNode.id)}
            onOpenEntry={onOpenEntry}
            onHeight={setSheetH}
          />
        )}
        {sheet}
      </main>
    );

  return (
    <main className="screen">
      <div className="map-top-row">
        <h1>Your map</h1>
        {active.length > 0 && switcher}
      </div>
      <LoopCard onRefresh={onRefresh} />
      <Inbox nodes={nodes} />
      {active.length === 0 ? (
        <p className="muted">
          Your map grows from your own words. After a few entries, update it above and Claude will suggest the themes, values and questions it
          notices. You decide what stays.
        </p>
      ) : (
        <MapList nodes={active} onSelect={setEditing} />
      )}
      <AddNode />
      <Emerged onOpenEntry={onOpenEntry} onSelectNode={(id) => (setView('network'), setFocused(id))} />
      <Retired nodes={nodes.filter((n) => n.status === 'retired')} onSelect={setEditing} />
      {sheet}
    </main>
  );
}

// ---------- Focus card (MAP-1, MAP-3, MAP-5): one thing, and what's emerged around it ----------

function NodeFocus({
  node,
  all,
  related,
  onClose,
  onFocus,
  onEdit,
  onOpenEntry,
  onHeight,
}: {
  node: MapNode;
  all: MapNode[];
  related: Relation[];
  onClose: () => void;
  onFocus: (id: string) => void;
  onEdit: () => void;
  onOpenEntry: (id: string) => void;
  onHeight: (h: number) => void;
}) {
  const insights = useLiveQuery(
    async () => (await db.insights.orderBy('createdAt').reverse().toArray()).filter((i) => i.status !== 'dismissed' && i.nodeIds.includes(node.id)),
    [node.id],
  );
  const ref = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const read = () => onHeight(el.getBoundingClientRect().height + 110);
    read();
    const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(read) : null;
    ro?.observe(el);
    return () => ro?.disconnect();
  }, [onHeight]);
  const byId = new Map(all.map((n) => [n.id, n]));
  const conf = confidence(node);
  // Strongest first: a direct link, then shared insights, then shared entries.
  const links = related
    .filter((r) => r[0] === node.id || r[1] === node.id)
    .map((r) => byId.get(r[0] === node.id ? r[1] : r[0]))
    .filter((n): n is MapNode => !!n && n.status === 'active');
  const quotes = [...node.evidence].sort((a, b) => b.date.localeCompare(a.date));

  return (
    <section ref={ref} className={`map-focus t-${node.type}`} aria-label={node.label}>
      <div className="map-focus-head">
        <p className="eyebrow">
          <span className="dot" /> {typeLabel(node.type)} · {conf > 0.75 ? 'strong' : conf > 0.45 ? 'growing' : 'faint'}
        </p>
        <button className="btn btn-quiet small" onClick={onClose}>
          Close
        </button>
      </div>
      <p className="list-title">{node.label}</p>
      {node.note && <p className="small">{node.note}</p>}
      <div className="map-focus-body">
        {!!insights?.length && (
          <>
            <h2>What’s emerged</h2>
            {insights.map((i) => (
              <div key={i.id} className="map-focus-insight">
                <p className="eyebrow">{i.kind === 'echo' ? 'Echo' : KIND_LABEL[i.kind]}</p>
                <p className="small">{i.kind === 'echo' && i.echo ? `${i.echo.name}: ${i.echo.summary}` : i.text}</p>
              </div>
            ))}
          </>
        )}
        <h2>In your words</h2>
        {quotes.length === 0 && <p className="muted small">You added this yourself.</p>}
        {quotes.slice(0, 3).map((e, i) => (
          <blockquote key={i} className="quote small">
            “{e.quote}”
            <button className="link small" onClick={() => onOpenEntry(e.entryId)}>
              {shortDate(e.date)}
            </button>
          </blockquote>
        ))}
        {quotes.length > 3 && <p className="muted small">And {quotes.length - 3} more in Details.</p>}
        {links.length > 0 && (
          <>
            <h2>Related</h2>
            <div className="row">
              {links.map((n) => (
                <button key={n.id} className={`chip link small t-${n.type}`} onClick={() => onFocus(n.id)}>
                  {n.label}
                </button>
              ))}
            </div>
          </>
        )}
      </div>
      <button className="btn small" onClick={onEdit}>
        Details and changes
      </button>
    </section>
  );
}

// ---------- The loop ----------

function LoopCard({ onRefresh }: { onRefresh: () => void }) {
  const waiting = useLiveQuery(async () => (await entriesToAnalyse(db)).length, []);
  const lastRun = useLiveQuery(() => db.analysisRuns.orderBy('createdAt').last(), []);
  const pending = useLiveQuery(() => getPendingRequest(db), []);
  const [showRead, setShowRead] = useState(false);

  return (
    <section className="card" aria-label="Refresh with Claude">
      <p className="eyebrow">Refresh with Claude</p>
      <p>
        {pending
          ? 'A file went to Claude. Bring its reply back to finish.'
          : waiting === undefined
            ? ''
            : waiting === 0
              ? 'Your map is up to date with your entries. You can still plan more prompts.'
              : `${waiting} ${waiting === 1 ? 'entry' : 'entries'} since your last refresh.`}
      </p>
      <button className="btn btn-primary" onClick={onRefresh}>
        {pending ? 'Bring the reply back' : 'Refresh with Claude'}
      </button>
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

export function Inbox({ nodes }: { nodes: MapNode[] }) {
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

// ---------- List ----------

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
            <textarea className="field" rows={2} spellCheck={false} placeholder="A line in your own words" value={note} onChange={(e) => setNoteText(e.target.value)} />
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
