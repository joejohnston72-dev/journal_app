import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { bellsBetween, clock, newSit, pause, remainingMs, resume, satMs, start, stop, tick, type Sit } from '../../session/timer';
import { breathTone, chime, claimAudio, stopBreath, strike, unlockAudio } from '../../session/bell';
import { keepScreenOn } from '../../session/wakeLock';
import { useNow } from './useNow';
import { SIT_MINUTES, saveSit, savedSit, type SitMinutes } from '../../session/plan';
import { BREATHS, QUESTIONS, breathMinutes, breathMs, countAt, phaseAt, recommend, roundLabel, saveCheckIn, savedCheckIn, soundFor, type BreathId, type CheckIn, type SitRating } from '../../session/recommend';
import type { Tone } from '../../session/tone';
import { withTransition } from '../motion';
import type { SwipeNav } from '../swipe';
import { BreathOrb } from './BreathOrb';

const SETTLE_SECONDS = 15;
/** "Get ready" before the first breath. */
const LEAD_MS = 3000;
const makeSit = (m: number) => newSit(m, { settleSeconds: SETTLE_SECONDS, intervalMinutes: m >= 10 ? 5 : 0 });

export interface SitResult {
  seconds: number;
  guided: boolean;
  checkIn: CheckIn | null;
  practice: string | null;
  breathId: BreathId | null;
  breathSeconds: number;
  rating: SitRating | null;
}

type Step = 'checkin' | 'ready' | 'breath' | 'sit' | 'rate';

/** What the session's bar shows for the current step. */
export interface MeditateView {
  step: Step;
  tone: Tone;
  title: string;
  next: string;
  /** Breathing or sitting: the bar dims. */
  quiet: boolean;
  canBack: boolean;
  canSkip: boolean;
}

interface Props {
  onProgress: (p: number) => void;
  onDone: (r: SitResult) => void;
  next?: 'journal' | 'close';
  /** A sit already finished this session: open on its rating, so going back never loses it. */
  initial?: SitResult | null;
  sound?: boolean;
  /** To the stage before Meditate, if there is one. */
  onBack?: () => void;
  onView?: (v: MeditateView) => void;
  /** Where swipes and the back button go; kept up to date with each step. */
  nav?: RefObject<SwipeNav>;
}

/**
 * RIT-2 Meditate, with the MED-1 check-in (owner, 17 Dec 2026): three taps
 * recommend a practice; a page explains it and waits for "Tap to begin"
 * (owner, 29 Dec 2026); the breath guide runs with soft tones; then the
 * unguided timer with bowl bells and the screen kept on, then an optional
 * rating. Time comes from the clock, so the sit is right even if the phone sleeps.
 */
export function Meditate({ onProgress, onDone, next = 'close', initial = null, sound = true, onBack, onView, nav }: Props) {
  const [minutes, setMinutes] = useState<SitMinutes>(() => savedSit());
  const [sit, setSit] = useState<Sit>(() => makeSit(minutes));
  const [checkIn, setCheckIn] = useState<CheckIn>(() => savedCheckIn());
  const [stronger, setStronger] = useState(false);
  const [step, setStep] = useState<Step>(initial ? 'rate' : 'checkin');
  const [breathStart, setBreathStart] = useState(0);
  const [breathPausedAt, setBreathPausedAt] = useState<number | null>(null);
  const [breathSeconds, setBreathSeconds] = useState(0);
  const [rating, setRating] = useState<SitRating | null>(initial?.rating ?? null);
  const [satSeconds, setSatSeconds] = useState(initial?.seconds ?? 0);
  const prev = useRef({ sit, at: Date.now() });
  const now = useNow(step === 'breath' ? 50 : 250);

  const practice = recommend(checkIn);
  const breathId: BreathId | null = practice.breath ? (stronger && practice.stronger ? practice.stronger : practice.breath) : null;
  const breath = breathId ? BREATHS[breathId] : null;
  const name = breath && stronger ? breath.name : practice.name;
  const touched = Boolean(checkIn.feel || checkIn.attention || checkIn.want);

  // Bring the timer up to the clock and ring any bells due since last look.
  useEffect(() => {
    if (sit.state !== 'settling' && sit.state !== 'running') return;
    const nextSit = tick(sit, now);
    for (const b of bellsBetween(nextSit, prev.current.sit, prev.current.at, now)) strike(b);
    prev.current = { sit: nextSit, at: now };
    if (nextSit !== sit) setSit(nextSit);
  }, [now, sit]);

  const startSit = () =>
    withTransition(() => {
      const t = Date.now();
      const fresh = makeSit(minutes);
      prev.current = { sit: fresh, at: t };
      setSit(start(fresh, t));
      setStep('sit');
    }, 'stage');

  // Where the breath is. Below zero is the "get ready" count.
  const breathElapsed = () => (breathPausedAt ?? Date.now()) - breathStart;
  const elapsed = (breathPausedAt ?? now) - breathStart;
  const breathing = step === 'breath' && breath !== null;
  const guide = breath && breathing ? phaseAt(breath, elapsed) : null;

  // The breath guide hands over to the sit by itself when it's done.
  useEffect(() => {
    if (guide?.done) {
      setBreathSeconds(Math.round(breathMs(breath!) / 1000));
      startSit();
    }
  }, [guide?.done]);

  // A soft tone for each part of the breath; they fade when you pause, skip or leave.
  const tonesOn = breathing && breathPausedAt === null && elapsed >= 0 && !guide?.done;
  useEffect(() => (tonesOn ? stopBreath : undefined), [tonesOn]);
  useEffect(() => {
    if (tonesOn && guide) breathTone(soundFor(guide.phase), guide.phase.seconds * (1 - guide.progress));
  }, [tonesOn, sound, guide?.index, guide?.round]);
  // From "Tap to begin" to the end bell, sound works even with the Silent switch on.
  const listening = step !== 'checkin' && !initial;
  useEffect(() => (listening && sound ? claimAudio() : undefined), [listening, sound]);

  useEffect(() => {
    if (step === 'breath' && breath) onProgress(Math.min(1, Math.max(0, elapsed) / breathMs(breath)) * 0.2);
    else if (step === 'rate') onProgress(1);
    else if (step === 'sit') onProgress(0.2 + (sit.durationMs ? (satMs(sit, now) / sit.durationMs) * 0.8 : 0));
    else onProgress(0);
  }, [now, sit, step, breath, elapsed, onProgress]);

  const sitting = sit.state === 'settling' || sit.state === 'running' || sit.state === 'paused';
  const screenOn = sitting || step === 'breath';
  useEffect(() => (screenOn ? keepScreenOn() : undefined), [screenOn]);

  const toRate = (s: Sit) =>
    withTransition(() => {
      setSatSeconds(Math.round(satMs(s, Date.now()) / 1000));
      setStep('rate');
    }, 'stage');
  // A sit that runs to the end goes straight to the rating.
  useEffect(() => {
    if (sit.state === 'finished' && step === 'sit') toRate(sit);
  }, [sit.state, step]);

  const pick = (key: keyof CheckIn, id: string) => {
    const c = { ...checkIn, [key]: checkIn[key] === id ? null : id } as CheckIn;
    setCheckIn(c);
    saveCheckIn(c);
  };

  const toReady = (direction: 'stage' | 'stage-back' = 'stage') => {
    unlockAudio();
    if (direction === 'stage') chime();
    withTransition(() => {
      setSit(makeSit(minutes));
      setBreathSeconds(0);
      setStep('ready');
    }, direction);
  };
  const begin = () => {
    unlockAudio();
    if (!breath) return startSit();
    withTransition(() => {
      setBreathPausedAt(null);
      setBreathStart(Date.now() + LEAD_MS);
      setStep('breath');
    }, 'stage');
  };
  const pauseBreath = () => {
    unlockAudio();
    if (breathPausedAt === null) setBreathPausedAt(Date.now());
    else {
      setBreathStart(breathStart + Date.now() - breathPausedAt);
      setBreathPausedAt(null);
    }
  };
  const skipBreath = () => {
    setBreathSeconds(Math.max(0, Math.round(breathElapsed() / 1000)));
    startSit();
  };
  const endSit = () => {
    const s = stop(sit, Date.now());
    setSit(s);
    toRate(s);
  };
  const finish = () =>
    onDone(
      initial
        ? { ...initial, rating }
        : {
            seconds: satSeconds,
            guided: false,
            checkIn: touched ? checkIn : null,
            practice: practice.id,
            breathId,
            breathSeconds,
            rating,
          },
    );

  // Swiping never ends a sit that has started: only the button does.
  const moves: SwipeNav =
    step === 'checkin'
      ? { back: onBack, forward: () => toReady() }
      : step === 'ready'
        ? { back: () => withTransition(() => setStep('checkin'), 'stage-back'), forward: begin }
        : step === 'breath'
          ? { back: () => toReady('stage-back'), forward: skipBreath }
          : step === 'sit'
            ? { back: sit.state === 'settling' ? () => toReady('stage-back') : undefined }
            : { forward: finish };
  useLayoutEffect(() => {
    if (!nav) return;
    nav.current = moves;
    return () => {
      nav.current = {};
    };
  });

  const after = next === 'journal' ? 'journal' : 'close';
  const view: MeditateView = {
    step,
    tone: step === 'checkin' ? 'dawn' : step === 'breath' || (step === 'ready' && breath) ? 'breathe' : 'sit',
    title: { checkin: 'Check in', ready: breath ? 'Breathe' : 'Sit', breath: 'Breathe', sit: 'Sit', rate: 'After the sit' }[step],
    next: {
      checkin: breath ? `Next: breathe, ${breathMinutes(breath)}` : `Next: sit, ${minutes} min`,
      ready: breath ? `Next: sit, ${minutes} min` : `Next: ${after}`,
      breath: `Next: sit, ${minutes} min`,
      sit: `Next: ${after}`,
      rate: `Next: ${after}`,
    }[step],
    quiet: step === 'breath' || step === 'sit',
    canBack: Boolean(moves.back),
    canSkip: step === 'checkin' || step === 'ready',
  };
  useLayoutEffect(() => {
    onView?.(view);
  }, [view.step, view.tone, view.title, view.next, view.canBack]);

  if (step === 'checkin') {
    return (
      <div key="checkin" className="stage meditate meditate-checkin">
        <div className="checkin-body">
          <h2 className="checkin-title">How are you, right now?</h2>
          {QUESTIONS.map((q) => (
            <div key={q.key} className="checkin-q" role="radiogroup" aria-label={q.label}>
              <p className="checkin-label">{q.label}</p>
              <p className="checkin-hint">{q.hint}</p>
              <div className="pills">
                {q.options.map((o) => (
                  <button key={o.id} type="button" role="radio" className="pill" aria-checked={checkIn[q.key] === o.id} onClick={() => pick(q.key, o.id)}>
                    {o.label}
                  </button>
                ))}
              </div>
            </div>
          ))}
          <section className="rec-card" aria-label="Recommended practice" aria-live="polite">
            <p className="rec-eyebrow">Try this</p>
            <p className="rec-name">{name}</p>
            <p className="rec-row">
              <span className="rec-key">Breathe</span>
              <span>{breath ? breath.pattern : 'Natural. No counting.'}</span>
            </p>
            <p className="rec-row">
              <span className="rec-key">Sit</span>
              <span>{practice.sit}</span>
            </p>
            {practice.stronger && (
              <button type="button" className="btn btn-quiet small rec-stronger" aria-pressed={stronger} onClick={() => setStronger(!stronger)}>
                {stronger ? 'Back to the gentle version' : `Stronger: ${BREATHS[practice.stronger].name}`}
              </button>
            )}
            {stronger && breath?.caution && <p className="rec-caution">{breath.caution}</p>}
          </section>
        </div>
        <div className="stage-foot">
          <div className="length-chips" role="radiogroup" aria-label="How long to sit?">
            {SIT_MINUTES.map((n) => (
              <button
                key={n}
                type="button"
                role="radio"
                aria-checked={n === minutes}
                onClick={() => {
                  setMinutes(n);
                  saveSit(n);
                  setSit(makeSit(n));
                }}
              >
                {n}
                <span className="length-unit"> min</span>
              </button>
            ))}
          </div>
          <button className="btn btn-primary btn-block" onClick={() => toReady()}>
            Continue
          </button>
        </div>
      </div>
    );
  }

  if (step === 'ready') {
    return (
      <div key="ready" className="stage meditate meditate-breath">
        <div className="breath-top">
          <h2 className="checkin-title">{name}</h2>
          <p className="breath-how">{breath ? breath.how : practice.sit}</p>
        </div>
        <button type="button" className="breath-button" onClick={begin}>
          <BreathOrb breath={null} elapsed={() => 0}>
            <span className="breath-start">Tap to begin</span>
          </BreathOrb>
        </button>
        <div className="breath-under">
          <p>{breath ? 'Follow the circle. It grows as you breathe in and shrinks as you breathe out.' : `A bell starts your ${minutes} minutes and another ends them.`}</p>
          {breath?.caution && <p className="rec-caution">{breath.caution}</p>}
        </div>
        {/* Holds the space the buttons take next, so the circle doesn't move. */}
        <div className="stage-foot" aria-hidden="true" />
      </div>
    );
  }

  if (step === 'breath' && breath && guide) {
    const p = guide.phase;
    const ready = elapsed < 0;
    const paused = breathPausedAt !== null;
    const cue = paused ? 'Paused' : ready ? 'Get ready' : p.cue === 'Hold, empty' ? 'Hold' : p.cue;
    const count = paused ? null : ready ? Math.ceil(-elapsed / 1000) : countAt(p, guide.progress);
    return (
      <div key="breath" className="stage meditate meditate-breath">
        <div className="breath-top" />
        <button type="button" className="breath-button" onClick={pauseBreath} aria-label={paused ? 'Go on' : 'Pause'}>
          <BreathOrb breath={breath} elapsed={breathElapsed}>
            <span key={`${cue}-${guide.round}-${guide.index}`} className="breath-cue">
              {cue}
            </span>
            <span className="breath-count">{count ?? ''}</span>
          </BreathOrb>
        </button>
        <div className="breath-under">
          <p>{roundLabel(breath, guide.index, guide.round)}</p>
          <p className="visually-hidden" aria-live="polite">
            {cue}
          </p>
        </div>
        <div className="stage-foot btn-duo">
          <button className="btn btn-quiet" onClick={pauseBreath}>
            {paused ? 'Go on' : 'Pause'}
          </button>
          <button className="btn btn-quiet" onClick={skipBreath}>
            Skip to sit
          </button>
        </div>
      </div>
    );
  }

  if (step === 'rate') {
    const mins = Math.max(0, Math.round(satSeconds / 60));
    return (
      <div key="rate" className="stage meditate meditate-rate">
        <div className="sit-body rate-body">
          <h2 className="checkin-title">{mins ? `${mins} minute${mins === 1 ? '' : 's'}. Well sat.` : 'Well sat.'}</h2>
          {!initial && <p className="muted">{name}</p>}
          <p className="checkin-label">How do you feel compared with before?</p>
          <div className="pills pills-even" role="radiogroup" aria-label="How do you feel compared with before?">
            {(['better', 'same', 'worse'] as const).map((r) => (
              <button key={r} type="button" role="radio" className="pill" aria-checked={rating === r} onClick={() => setRating(rating === r ? null : r)}>
                {r[0]!.toUpperCase() + r.slice(1)}
              </button>
            ))}
          </div>
          <p className="checkin-hint">Optional. Over time this shows which practices help you most.</p>
        </div>
        <div className="stage-foot">
          <button className="btn btn-primary btn-block" onClick={finish}>
            {next === 'journal' ? 'On to journal' : 'On to close'}
          </button>
        </div>
      </div>
    );
  }

  const settling = sit.state === 'settling';
  const paused = sit.state === 'paused';
  const settleLeft = sit.startedAt === null ? SETTLE_SECONDS : Math.max(0, Math.ceil((sit.settleMs - (now - sit.startedAt - sit.pausedMs)) / 1000));
  return (
    <div key="sit" className="stage meditate meditate-sit" data-sitting={sitting || undefined}>
      <div className="breath-top">
        <h2 className="checkin-title">{settling ? 'Now, just sit' : ''}</h2>
        <p className="breath-how">{practice.sit}</p>
      </div>
      <button
        className="sit-ring"
        aria-label={sit.state === 'running' || settling ? 'Pause' : paused ? 'Resume' : undefined}
        disabled={sit.state === 'finished'}
        onClick={() => {
          unlockAudio();
          setSit(paused ? resume(sit, Date.now()) : pause(sit, Date.now()));
        }}
      >
        <span className="sit-clock">{settling ? 'Settle in' : clock(remainingMs(sit, now))}</span>
        <span className="muted small">{paused ? 'Paused · tap to go on' : settling ? `Bell in ${settleLeft}` : 'Tap to pause'}</span>
      </button>
      <div className="breath-under">{sit.intervalMs > 0 && settling && <p>A soft bell every {sit.intervalMs / 60_000} minutes.</p>}</div>
      <div className="stage-foot">
        <button className="btn btn-quiet" onClick={endSit}>
          End the sit
        </button>
      </div>
    </div>
  );
}
