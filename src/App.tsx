import { useEffect, useRef, useState } from 'react';
import { Today } from './ui/Today';
import { Journal } from './ui/Journal';
import { Settings } from './ui/Settings';
import { Refresh } from './ui/Refresh';
import { MapScreen } from './ui/MapScreen';
import { EntryEditor } from './ui/EntryEditor';
import { Reflect } from './ui/Reflect';
import { db } from './db/schema';
import { findTodaysEntry, findTodaysNotes } from './db/entries';
import { fallbackPrompt, todaysPrompt } from './prompts/library';
import { startMorning } from './session/record';
import type { FirstPath, Length } from './session/plan';
import { partOfDay } from './ui/timeOfDay';
import { SessionScreen } from './ui/session/SessionScreen';
import { cleanPromptText } from './prompts/clean';
import type { ShownPrompt } from './ui/session/PromptStage';
import { Icon } from './ui/icons';
import { QuickAdd } from './ui/QuickAdd';
import { CAPTURES, type Capture } from './ui/quickMenu';
import { Iris } from './ui/Iris';
import { ChoosePassword } from './ui/ChoosePassword';
import { tabDirection, withTransition } from './ui/motion';
import { useSwipe } from './ui/swipe';
import type { IrisOrigin } from './ui/HoldToBegin';

type Tab = 'today' | 'journal' | 'map' | 'settings';
/** UX-4: the floating pill. Settings lives behind a button at the top of Today. */
export const TABS: { id: Exclude<Tab, 'settings'>; label: string }[] = [
  { id: 'today', label: 'Today' },
  { id: 'journal', label: 'Journal' },
  { id: 'map', label: 'Map' },
];

interface Editing {
  entryId?: string;
  prompt?: string;
  promptId?: string;
  capture?: boolean;
  /** CAP-1: a quick note, written on the day's own Quick notes page. */
  quick?: boolean;
  kind?: { label: string; placeholder: string };
  key: number;
}

/** Order of screens for the slide direction (UX-2). Settings sits just past Today. */
const SCREEN_ORDER: readonly Tab[] = ['today', 'journal', 'map', 'settings'];

export function App() {
  const [tab, setTabNow] = useState<Tab>(() => (new URLSearchParams(location.search).get('tab') as Tab) || 'today');
  const [editing, setEditing] = useState<Editing | null>(null);
  // UX-2: every screen change eases; tabs slide the way you moved along the bar.
  const setTab = (to: Tab) => {
    if (to !== tab) withTransition(() => setTabNow(to), tabDirection(SCREEN_ORDER, tab, to));
  };
  // UX-2: swipe between tabs. The map itself keeps its own dragging.
  const main = useRef<HTMLDivElement>(null);
  const at = TABS.findIndex((t) => t.id === tab);
  const [before, after] = tab === 'settings' ? [TABS[0], undefined] : [TABS[at - 1], TABS[at + 1]];
  useSwipe(main, { back: before && (() => setTab(before.id)), forward: after && (() => setTab(after.id)) }, '.screen, .map-full');
  // Home-screen "Start writing" shortcut: open straight into today's page.
  useEffect(() => {
    if (new URLSearchParams(location.search).get('action') !== 'write') return;
    void findTodaysEntry(db).then((e) => setEditing({ entryId: e?.id, capture: true, key: Date.now() }));
  }, []);

  const [refreshing, setRefreshing] = useState(false);
  const refresh = (on: boolean) => withTransition(() => setRefreshing(on), on ? 'up' : 'down');
  const [reflecting, setReflecting] = useState<{ entryId: string; promptId?: string } | null>(null);
  const open = (opts: { entryId?: string; prompt?: string; promptId?: string; capture?: boolean; quick?: boolean; kind?: { label: string; placeholder: string } }) => {
    const next = { ...opts, key: Date.now() };
    withTransition(() => setEditing(next), 'up');
  };

  // RIT-1: Hold to begin opens the morning session like an iris.
  const [session, setSession] = useState<{ id: string; length: Length; prompt: ShownPrompt; iris?: IrisOrigin; first: FirstPath } | null>(null);
  const beginSession = async ({ iris, length, gentle, first = 'journal' }: { iris?: IrisOrigin; length: Length; gentle?: { text: string }; first?: FirstPath }) => {
    // Gentle return: the light prompt Today showed, not the planned one (which stays on its day).
    const p = gentle ? null : await todaysPrompt(db);
    const row = await startMorning(db, { promptId: p?.id ?? null, length, first });
    setSession({ id: row.id, length, iris, first, prompt: { id: p?.id ?? null, text: gentle?.text ?? cleanPromptText(p?.text ?? fallbackPrompt()), why: gentle ? 'A light one to come back in' : (p?.why ?? null) } });
  };
  const closeEditor = (savedEntryId?: string, wrote?: boolean) => {
    // Only sessions started from today's prompt, where something was written, get the close step.
    const reflect = Boolean(savedEntryId && wrote && editing?.prompt);
    withTransition(() => {
      if (reflect) setReflecting({ entryId: savedEntryId!, promptId: editing?.promptId });
      setEditing(null);
    }, reflect ? 'fade' : 'down');
  };

  // CAP-1: + Quick thought, on every screen. Quick notes go on their own page for the day, never into the prompt answer (owner, 10 Dec 2026).
  const quickThought = async (c: Capture = 'thought') => {
    const e = await findTodaysNotes(db);
    const k = CAPTURES.find((x) => x.id === c) ?? CAPTURES.find((x) => x.id === 'thought')!;
    open({ entryId: e?.id, capture: true, quick: true, kind: { label: k.label, placeholder: k.placeholder } });
  };

  // Today's page with today's prompt, from anywhere (Calendar uses it).
  const writeToday = async () => {
    const [p, e] = await Promise.all([todaysPrompt(db), findTodaysEntry(db)]);
    open({ entryId: e?.id, prompt: p ? cleanPromptText(p.text) : undefined, promptId: p?.id, capture: true });
  };

  return (
    <div className="app">
      {/* Depth (owner, 17 Dec 2026): a soft light that drifts and follows the time of day. */}
      <div className="sky" data-part={partOfDay()} aria-hidden="true" />
      {/* Behind a full-screen page or the session, the app can't be reached by Tab or VoiceOver. */}
      <div ref={main} className="app-main" inert={Boolean(editing || session || reflecting || refreshing)}>
        {tab === 'today' && <Today onRefresh={() => refresh(true)} onSettings={() => setTab('settings')} onBegin={(o) => void beginSession(o)} onOpenEntry={(entryId) => open({ entryId })} onJournal={() => setTab('journal')} />}
        {tab === 'journal' && <Journal onOpen={(entryId) => open({ entryId })} onWriteToday={() => void writeToday()} />}
        {tab === 'map' && <MapScreen onOpenEntry={(entryId) => open({ entryId })} onRefresh={() => refresh(true)} />}
        {tab === 'settings' && <Settings onRefresh={() => refresh(true)} />}

        <div className="dock">
          <nav className="tabbar" aria-label="Main">
            {TABS.map((t) => (
              <button key={t.id} className="tab" aria-label={t.label} aria-current={tab === t.id ? 'page' : undefined} onClick={() => setTab(t.id)}>
                <Icon name={t.id} />
              </button>
            ))}
          </nav>
          <QuickAdd onPick={(c) => void quickThought(c)} />
        </div>
      </div>

      {editing && (
        <EntryEditor key={editing.key} entryId={editing.entryId} prompt={editing.prompt} promptId={editing.promptId} capture={editing.capture} quick={editing.quick} kind={editing.kind} onClose={closeEditor} />
      )}
      {refreshing && <Refresh onClose={() => refresh(false)} />}
      {session && (
        <Iris key={session.id} origin={session.iris}>
          <SessionScreen sessionId={session.id} length={session.length} prompt={session.prompt} first={session.first} onExit={() => withTransition(() => setSession(null), 'down')} />
        </Iris>
      )}
      <ChoosePassword />
      {reflecting && <Reflect entryId={reflecting.entryId} promptId={reflecting.promptId} onDone={() => withTransition(() => setReflecting(null), 'down')} />}
    </div>
  );
}
