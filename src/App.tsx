import { useEffect, useState } from 'react';
import { Today } from './ui/Today';
import { Journal } from './ui/Journal';
import { Settings } from './ui/Settings';
import { MapScreen } from './ui/MapScreen';
import { EntryEditor } from './ui/EntryEditor';
import { Reflect } from './ui/Reflect';
import { db } from './db/schema';
import { findTodaysEntry } from './db/entries';
import { todaysPrompt } from './prompts/library';

type Tab = 'today' | 'journal' | 'map' | 'settings';
const TABS: { id: Tab; label: string }[] = [
  { id: 'today', label: 'Today' },
  { id: 'journal', label: 'Journal' },
  { id: 'map', label: 'Map' },
  { id: 'settings', label: 'Settings' },
];

interface Editing {
  entryId?: string;
  prompt?: string;
  promptId?: string;
  capture?: boolean;
  key: number;
}

export function App() {
  const [tab, setTab] = useState<Tab>(() => (new URLSearchParams(location.search).get('tab') as Tab) || 'today');
  const [editing, setEditing] = useState<Editing | null>(null);
  // Home-screen "Start writing" shortcut: open straight into today's page.
  useEffect(() => {
    if (new URLSearchParams(location.search).get('action') !== 'write') return;
    void findTodaysEntry(db).then((e) => setEditing({ entryId: e?.id, capture: true, key: Date.now() }));
  }, []);

  const [reflecting, setReflecting] = useState<{ entryId: string; promptId?: string } | null>(null);
  const open = (opts: { entryId?: string; prompt?: string; promptId?: string; capture?: boolean }) => setEditing({ ...opts, key: Date.now() });
  const closeEditor = (savedEntryId?: string, wrote?: boolean) => {
    // Only sessions started from today's prompt, where something was written, get the close step.
    if (savedEntryId && wrote && editing?.prompt) setReflecting({ entryId: savedEntryId, promptId: editing.promptId });
    setEditing(null);
  };

  // Today's page with today's prompt, from anywhere (Calendar uses it).
  const writeToday = async () => {
    const [p, e] = await Promise.all([todaysPrompt(db), findTodaysEntry(db)]);
    open({ entryId: e?.id, prompt: p?.text, promptId: p?.id, capture: true });
  };

  return (
    <div className="app">
      {tab === 'today' && <Today onWrite={open} onUpdateMap={() => setTab('map')} />}
      {tab === 'journal' && <Journal onOpen={(entryId) => open({ entryId })} onWriteToday={() => void writeToday()} />}
      {tab === 'map' && <MapScreen onOpenEntry={(entryId) => open({ entryId })} />}
      {tab === 'settings' && <Settings />}

      <nav className="tabbar" aria-label="Main">
        {TABS.map((t) => (
          <button key={t.id} className="tab" aria-current={tab === t.id ? 'page' : undefined} onClick={() => setTab(t.id)}>
            {t.label}
          </button>
        ))}
      </nav>

      {editing && (
        <EntryEditor key={editing.key} entryId={editing.entryId} prompt={editing.prompt} promptId={editing.promptId} capture={editing.capture} onClose={closeEditor} />
      )}
      {reflecting && <Reflect entryId={reflecting.entryId} promptId={reflecting.promptId} onDone={() => setReflecting(null)} />}
    </div>
  );
}
