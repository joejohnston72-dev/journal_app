import { useCallback, useRef, useState, type ReactNode } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../../db/schema';
import { Icon } from '../icons';
import { findTodaysEntry } from '../../db/entries';
import { skipPrompt } from '../../prompts/library';
import { lighterPrompt } from '../../prompts/starter';
import { cleanPromptText } from '../../prompts/clean';
import { nextStage, planFor, STAGE_LABEL, type Length, type Stage } from '../../session/plan';
import { countWords, updateMorning } from '../../session/record';
import { EntryEditor } from '../EntryEditor';
import { Reflect } from '../Reflect';
import { withTransition } from '../motion';
import { CloseStage } from './CloseStage';
import { Meditate } from './Meditate';
import { PromptStage, type ShownPrompt } from './PromptStage';
import { PaperStage } from './PaperStage';
import { StageBar } from './StageBar';
import { useNow } from './useNow';

interface Props {
  sessionId: string;
  length: Length;
  prompt: ShownPrompt;
  /** Leaving keeps everything written and sat so far. */
  onExit: () => void;
}

/**
 * RIT-1 Session mode: full screen, no tab bar, five stages with the stage bar
 * that fills. Every stage can be skipped; nothing is lost by leaving.
 */
export function SessionScreen({ sessionId, length, prompt: first, onExit }: Props) {
  const plan = planFor(length);
  const [stage, setStageNow] = useState<Stage>('prompt');
  const [progress, setProgress] = useState(0);
  const [prompt, setPrompt] = useState(first);
  const [lighterTurn, setLighterTurn] = useState(0);
  const [entryId, setEntryId] = useState<string | undefined>();
  const [words, setWords] = useState(0);
  const [sitSeconds, setSitSeconds] = useState(0);
  const [paper, setPaper] = useState(false);
  const wordsBefore = useRef(0);

  const go = useCallback(
    (to: Stage | null) => {
      if (!to) return onExit();
      void updateMorning(db, sessionId, { stage: to });
      withTransition(() => {
        setProgress(0);
        setStageNow(to);
      }, 'forward');
    },
    [onExit, sessionId],
  );
  const next = () => go(nextStage(stage));

  // Write: start from today's page, so the morning's words stay on one page.
  const startWriting = async () => {
    const e = await findTodaysEntry(db);
    setEntryId(e?.id);
    wordsBefore.current = countWords(e?.body ?? '');
    go('write');
  };
  const doneWriting = async (savedId?: string, wrote?: boolean) => {
    let w = 0;
    if (savedId) {
      const e = await db.entries.get(savedId);
      w = Math.max(0, countWords(e?.body ?? '') - wordsBefore.current);
      setEntryId(savedId);
      await updateMorning(db, sessionId, { entryId: savedId, words: w });
    }
    setWords(w);
    go(wrote && savedId ? 'reflect' : 'meditate');
  };

  const head = (detail?: string, skip = true) => <StageBar stage={stage} progress={progress} detail={detail} onLeave={onExit} onSkip={skip ? next : undefined} />;

  if (stage === 'write' && paper) {
    return (
      <div className="session" role="dialog" aria-label="Morning session: writing on paper">
        {head()}
        <PaperStage
          minutes={plan.write}
          prompt={prompt.text}
          onProgress={setProgress}
          onDone={async (mins) => {
            await updateMorning(db, sessionId, { paperMinutes: Math.max(1, mins) });
            go('meditate');
          }}
        />
      </div>
    );
  }

  if (stage === 'write') {
    return (
      <WriteStage
        minutes={plan.write}
        render={(p, label) => (
          <EntryEditor
            entryId={entryId}
            prompt={prompt.text}
            promptId={prompt.id ?? undefined}
            capture
            onClose={(id, wrote) => void doneWriting(id, wrote)}
            top={<StageBar stage="write" progress={p} detail={label} status={<BackupMark entryId={entryId} />} onLeave={onExit} />}
          />
        )}
      />
    );
  }

  return (
    <div className="session" role="dialog" aria-label={`Morning session: ${STAGE_LABEL[stage]}`}>
      {stage === 'prompt' && (
        <>
          {head(undefined, false)}
          <PromptStage
            prompt={prompt}
            onWrite={() => void startWriting()}
            onNotToday={() => go('meditate')}
            onPaper={() => {
              setPaper(true);
              go('write');
            }}
            onSwap={
              prompt.id
                ? async () => {
                    const p = await skipPrompt(db, prompt.id!);
                    if (p) setPrompt({ id: p.id, text: cleanPromptText(p.text), why: p.why });
                  }
                : undefined
            }
            onLighter={() => {
              setPrompt({ id: null, text: lighterPrompt(new Date(), lighterTurn), why: 'A lighter one for today' });
              setLighterTurn(lighterTurn + 1);
            }}
          />
        </>
      )}
      {stage === 'reflect' && entryId && (
        <>
          {head()}
          <div className="stage">
            <Reflect
              sessionId={sessionId}
              entryId={entryId}
              promptId={prompt.id ?? undefined}
              onDone={() => go('meditate')}
            />
          </div>
        </>
      )}
      {stage === 'meditate' && (
        <>
          {head()}
          <Meditate
            minutes={plan.sit}
            onProgress={setProgress}
            onDone={({ seconds, guided }) => {
              setSitSeconds(seconds);
              void updateMorning(db, sessionId, { sitSeconds: seconds, guided });
              go('close');
            }}
          />
        </>
      )}
      {stage === 'close' && (
        <>
          {head(undefined, false)}
          <CloseStage
            words={words}
            sitMinutes={Math.round(sitSeconds / 60)}
            onClose={async ({ feeling, intention }) => {
              await updateMorning(db, sessionId, { feeling, intention, completedAt: Date.now() });
              onExit();
            }}
          />
        </>
      )}
    </div>
  );
}

/** The Write stage's bar fills over the planned minutes; writing on past it is fine. */
function WriteStage({ minutes, render }: { minutes: number; render: (progress: number, label: string) => ReactNode }) {
  const [startedAt] = useState(Date.now());
  const now = useNow(1000);
  const mins = Math.floor((now - startedAt) / 60_000);
  return <>{render(Math.min(1, (now - startedAt) / (minutes * 60_000)), `Write · ${Math.min(mins, minutes)} of ${minutes} min`)}</>;
}

/** "Not backed up" is the cloud with a slash (UX-4); a plain cloud once the server has it. */
function BackupMark({ entryId }: { entryId?: string }) {
  const entry = useLiveQuery(() => (entryId ? db.entries.get(entryId) : undefined), [entryId]);
  const backedUp = entry ? !entry.dirty : false;
  return (
    <span className="backup-mark" title={backedUp ? 'Backed up' : 'Not backed up yet'}>
      <Icon name={backedUp ? 'cloud' : 'cloud-off'} size={16} />
      <span className="visually-hidden">{backedUp ? 'Backed up' : 'Not backed up yet'}</span>
    </span>
  );
}
