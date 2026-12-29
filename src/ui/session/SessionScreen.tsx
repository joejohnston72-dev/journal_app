import { useCallback, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../../db/schema';
import { Icon } from '../icons';
import { findTodaysEntry } from '../../db/entries';
import { skipPrompt } from '../../prompts/library';
import { lighterPrompt } from '../../prompts/starter';
import { cleanPromptText } from '../../prompts/clean';
import { afterWriting, nextStage, STAGE_LABEL, stagesFor, type FirstPath, type Length, type Stage } from '../../session/plan';
import { countWords, updateMorning } from '../../session/record';
import { EntryEditor } from '../EntryEditor';
import { Reflect, type ReflectDraft } from '../Reflect';
import { withTransition } from '../motion';
import { chime, setSound, soundOn, unlockAudio } from '../../session/bell';
import { STAGE_TONE, type Tone } from '../../session/tone';
import { useSwipe, type SwipeNav } from '../swipe';
import { CloseStage, type CloseDraft } from './CloseStage';
import { openEndedProgress } from '../../session/plan';
import { Meditate, type MeditateView, type SitResult } from './Meditate';
import { PromptStage, type ShownPrompt } from './PromptStage';
import { PaperStage } from './PaperStage';
import { StageBar } from './StageBar';
import { useNow } from './useNow';

interface Props {
  sessionId: string;
  length: Length;
  prompt: ShownPrompt;
  /** Home's path: Meditate first sits before writing (owner, 17 Dec 2026). */
  first?: FirstPath;
  /** Leaving keeps everything written and sat so far. */
  onExit: () => void;
}

/**
 * RIT-1 Session mode: full screen, no tab bar, five stages with the stage bar
 * that fills. Every stage can be skipped; nothing is lost by leaving.
 */
export function SessionScreen({ sessionId, prompt: firstPrompt, first = 'journal', onExit }: Props) {
  const [stage, setStageNow] = useState<Stage>(() => stagesFor(first)[0]!);
  const [progress, setProgress] = useState(0);
  const [prompt, setPrompt] = useState(firstPrompt);
  const [lighterTurn, setLighterTurn] = useState(0);
  const [entryId, setEntryId] = useState<string | undefined>();
  const [words, setWords] = useState(0);
  /** The finished sit, so going back to it never starts over or loses it. */
  const [sat, setSat] = useState<SitResult | null>(null);
  const [view, setView] = useState<MeditateView | null>(null);
  const [sound, setSoundNow] = useState(() => soundOn());
  /** Stages already visited, for going back the way you came. */
  const [trail, setTrail] = useState<Stage[]>([]);
  /** Something was written this session, even if you went back to the prompt since. */
  const [hasWritten, setHasWritten] = useState(false);
  const reflectDraft = useRef<ReflectDraft>({ rating: null, note: '' });
  const closeDraft = useRef<CloseDraft>({ feeling: null, intention: '' });
  /** What the stage on screen adds: Meditate's own steps, Reflect's save. */
  const nav = useRef<SwipeNav>({});
  const [paper, setPaper] = useState(false);
  const wordsBefore = useRef<number | null>(null);

  const go = useCallback(
    (to: Stage | null) => {
      if (!to) return onExit();
      void updateMorning(db, sessionId, { stage: to });
      unlockAudio();
      chime();
      withTransition(() => {
        setProgress(0);
        setTrail((t) => [...t, stage]);
        setStageNow(to);
      }, 'stage');
    },
    [onExit, sessionId, stage],
  );
  // Writing on paper has no page to go back to, so it steps back past it.
  const trailBack = paper ? trail.filter((s) => s !== 'write') : trail;
  const previous = trailBack[trailBack.length - 1];
  const goBack = previous
    ? () => {
        void updateMorning(db, sessionId, { stage: previous });
        withTransition(() => {
          setProgress(0);
          setTrail(trailBack.slice(0, -1));
          if (previous === 'prompt') setPaper(false);
          setStageNow(previous);
        }, 'stage-back');
      }
    : undefined;
  const next = () => go(nextStage(stage, first));

  // Write: start from today's page, so the morning's words stay on one page.
  const startWriting = async () => {
    const e = await findTodaysEntry(db);
    setEntryId(e?.id);
    wordsBefore.current ??= countWords(e?.body ?? '');
    go('write');
  };
  /** Links the page to this session and counts its words. Returns whether anything was written. */
  const keepWriting = async (savedId?: string, wrote?: boolean) => {
    let w = 0;
    if (savedId) {
      const e = await db.entries.get(savedId);
      w = Math.max(0, countWords(e?.body ?? '') - (wordsBefore.current ?? 0));
      setEntryId(savedId);
      await updateMorning(db, sessionId, { entryId: savedId, words: w });
    }
    setWords(w);
    const any = Boolean(savedId && (wrote || hasWritten));
    setHasWritten(any);
    return any;
  };
  const doneWriting = async (savedId?: string, wrote?: boolean) => go((await keepWriting(savedId, wrote)) ? 'reflect' : afterWriting(first));

  const nextUp = (s: Stage) => {
    const n = nextStage(s, first);
    return n ? `Next: ${STAGE_LABEL[n].toLowerCase()}` : undefined;
  };
  const head = (skip = true) => <StageBar stage={stage} progress={progress} first={first} next={nextUp(stage)} onBack={goBack} onLeave={onExit} onSkip={skip ? next : undefined} />;
  const frame = (label: string, tone: Tone, at: string, moves: SwipeNav, children: ReactNode) => (
    <SessionFrame label={label} tone={tone} at={at} moves={moves} nav={nav}>
      {children}
    </SessionFrame>
  );

  if (stage === 'write' && paper) {
    return frame(
      'Session: writing on paper',
      'write',
      'paper',
      { back: goBack },
      <>
        {head()}
        <PaperStage
          prompt={prompt.text}
          onProgress={setProgress}
          onDone={async (mins) => {
            await updateMorning(db, sessionId, { paperMinutes: Math.max(1, mins) });
            go(afterWriting(first));
          }}
        />
      </>,
    );
  }

  if (stage === 'write') {
    return (
      <WriteStage
        render={(p, label) => (
          <EntryEditor
            entryId={entryId}
            prompt={prompt.text}
            promptId={prompt.id ?? undefined}
            capture
            onClose={(id, wrote) => void doneWriting(id, wrote)}
            onBack={async (id, wrote) => {
              await keepWriting(id, wrote);
              goBack?.();
            }}
            top={(back) => <StageBar stage="write" progress={p} first={first} detail={label} next={nextUp('write')} status={<BackupMark entryId={entryId} />} onBack={back} onLeave={onExit} />}
          />
        )}
      />
    );
  }

  if (stage === 'prompt') {
    return frame(
      'Session: Prompt',
      STAGE_TONE.prompt,
      'prompt',
      { back: goBack, forward: () => void startWriting() },
      <>
        {head(false)}
        <PromptStage
          prompt={prompt}
          onWrite={() => void startWriting()}
          onNotToday={() => go(afterWriting(first))}
          onPaper={
            hasWritten
              ? undefined
              : () => {
                  setPaper(true);
                  go('write');
                }
          }
          onSwap={
            prompt.id && !hasWritten
              ? async () => {
                  const p = await skipPrompt(db, prompt.id!);
                  if (p) withTransition(() => setPrompt({ id: p.id, text: cleanPromptText(p.text), why: p.why }), 'stage');
                }
              : undefined
          }
          onLighter={
            hasWritten
              ? undefined
              : () =>
                  withTransition(() => {
                    setPrompt({ id: null, text: lighterPrompt(new Date(), lighterTurn), why: 'A lighter one for today' });
                    setLighterTurn(lighterTurn + 1);
                  }, 'stage')
          }
        />
      </>,
    );
  }

  if (stage === 'reflect') {
    // Reflect adds its own way forward, which saves what you tapped.
    return frame(
      'Session: Reflect',
      STAGE_TONE.reflect,
      'reflect',
      { back: goBack },
      <>
        {head()}
        <div className="stage">
          {entryId && (
            <Reflect
              sessionId={sessionId}
              entryId={entryId}
              promptId={prompt.id ?? undefined}
              nextLabel={first === 'meditate' ? 'On to close' : 'On to meditate'}
              draft={reflectDraft.current}
              onDraft={(d) => (reflectDraft.current = d)}
              nav={nav}
              onDone={() => go(afterWriting(first))}
            />
          )}
        </div>
      </>,
    );
  }

  if (stage === 'meditate') {
    return frame(
      'Session: Meditate',
      view?.tone ?? 'dawn',
      `meditate-${view?.step ?? 'checkin'}`,
      {},
      <>
        <StageBar
          stage="meditate"
          progress={progress}
          first={first}
          detail={view?.title}
          next={view?.next}
          quiet={view?.quiet}
          status={
            <button
              className="icon-btn stage-leave"
              aria-label="Sounds"
              aria-pressed={sound}
              onClick={() => {
                setSound(!sound);
                setSoundNow(!sound);
              }}
            >
              <Icon name={sound ? 'sound' : 'sound-off'} size={18} />
            </button>
          }
          onBack={view?.canBack ? () => nav.current.back?.() : undefined}
          onLeave={onExit}
          onSkip={view?.canSkip ? next : undefined}
        />
        <Meditate
          onProgress={setProgress}
          next={first === 'meditate' ? 'journal' : 'close'}
          initial={sat}
          sound={sound}
          onBack={goBack}
          onView={setView}
          nav={nav}
          onDone={(r) => {
            setSat(r);
            void updateMorning(db, sessionId, { sitSeconds: r.seconds, guided: r.guided, checkIn: r.checkIn, practice: r.practice, breathId: r.breathId, breathSeconds: r.breathSeconds, sitRating: r.rating });
            go(nextStage('meditate', first));
          }}
        />
      </>,
    );
  }

  return frame(
    'Session: Close',
    STAGE_TONE.close,
    'close',
    { back: goBack },
    <>
      {head(false)}
      <CloseStage
        words={words}
        sitMinutes={Math.round((sat?.seconds ?? 0) / 60)}
        draft={closeDraft.current}
        onDraft={(d) => (closeDraft.current = d)}
        onClose={async ({ feeling, intention }) => {
          await updateMorning(db, sessionId, { feeling, intention, completedAt: Date.now() });
          onExit();
        }}
      />
    </>,
  );
}

/** The full-screen page a stage sits in: its colour, its swipes, and a fresh start at the top. */
function SessionFrame({ label, tone, at, moves, nav, children }: { label: string; tone: Tone; at: string; moves: SwipeNav; nav: RefObject<SwipeNav>; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  // Read at the moment of the swipe: Meditate and Reflect change where it goes as they move on.
  const now: SwipeNav = {
    get back() {
      return nav.current.back ?? moves.back;
    },
    get forward() {
      return nav.current.forward ?? moves.forward;
    },
  };
  useSwipe(ref, now, '.stage');
  useLayoutEffect(() => {
    if (ref.current) ref.current.scrollTop = 0;
  }, [at]);
  return (
    <div ref={ref} className="session" data-tone={tone} role="dialog" aria-label={label}>
      {children}
    </div>
  );
}

/**
 * Write takes as long as it takes (owner, 10 Dec 2026): no target. The bar
 * creeps toward full and never quite gets there; the label counts up.
 */
function WriteStage({ render }: { render: (progress: number, label: string) => ReactNode }) {
  const [startedAt] = useState(Date.now());
  const now = useNow(1000);
  const ms = now - startedAt;
  const mins = Math.floor(ms / 60_000);
  return <>{render(openEndedProgress(ms), mins ? `Write · ${mins} min` : 'Write')}</>;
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
