import { useEffect, useRef, useState } from 'react';
import { bellsBetween, clock, newSit, pause, remainingMs, resume, satMs, start, stop, tick, type Sit } from '../../session/timer';
import { strike, unlockAudio } from '../../session/bell';
import { keepScreenOn } from '../../session/wakeLock';
import { useNow } from './useNow';
import { SIT_MINUTES, saveSit, savedSit, type SitMinutes } from '../../session/plan';
import { BREATHS, QUESTIONS, breathMs, phaseAt, recommend, saveCheckIn, savedCheckIn, type BreathId, type CheckIn, type SitRating } from '../../session/recommend';

const SETTLE_SECONDS = 15;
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

type Step = 'checkin' | 'breath' | 'sit' | 'rate';

/**
 * RIT-2 Meditate, with the MED-1 check-in (owner, 17 Dec 2026): three taps
 * recommend a practice, a breath guide runs first, then the unguided timer
 * with bowl bells and the screen kept on, then an optional rating.
 * Time comes from the clock, so the sit is right even if the phone sleeps.
 */
export function Meditate({ onProgress, onDone, next = 'close' }: { onProgress: (p: number) => void; onDone: (r: SitResult) => void; next?: 'journal' | 'close' }) {
  const [minutes, setMinutes] = useState<SitMinutes>(() => savedSit());
  const [sit, setSit] = useState<Sit>(() => makeSit(minutes));
  const [checkIn, setCheckIn] = useState<CheckIn>(() => savedCheckIn());
  const [stronger, setStronger] = useState(false);
  const [step, setStep] = useState<Step>('checkin');
  const [breathStart, setBreathStart] = useState(0);
  const [breathSeconds, setBreathSeconds] = useState(0);
  const [rating, setRating] = useState<SitRating | null>(null);
  const [satSeconds, setSatSeconds] = useState(0);
  const prev = useRef({ sit, at: Date.now() });
  const now = useNow(step === 'breath' ? 100 : 250);

  const practice = recommend(checkIn);
  const breathId: BreathId | null = practice.breath ? (stronger && practice.stronger ? practice.stronger : practice.breath) : null;
  const breath = breathId ? BREATHS[breathId] : null;
  const touched = Boolean(checkIn.feel || checkIn.attention || checkIn.want);

  // Bring the timer up to the clock and ring any bells due since last look.
  useEffect(() => {
    if (sit.state !== 'settling' && sit.state !== 'running') return;
    const nextSit = tick(sit, now);
    for (const b of bellsBetween(nextSit, prev.current.sit, prev.current.at, now)) strike(b);
    prev.current = { sit: nextSit, at: now };
    if (nextSit !== sit) setSit(nextSit);
  }, [now, sit]);

  const startSit = () => {
    const t = Date.now();
    prev.current = { sit, at: t };
    setSit(start(sit, t));
    setStep('sit');
  };

  // The breath guide hands over to the sit by itself when it's done.
  const guide = breath && step === 'breath' ? phaseAt(breath, now - breathStart) : null;
  useEffect(() => {
    if (guide?.done) {
      setBreathSeconds(Math.round(breathMs(breath!) / 1000));
      startSit();
    }
  }, [guide?.done]);

  useEffect(() => {
    if (step === 'breath' && breath) onProgress(Math.min(1, (now - breathStart) / breathMs(breath)) * 0.2);
    else if (step === 'sit' || step === 'rate') onProgress(0.2 + (sit.durationMs ? (satMs(sit, now) / sit.durationMs) * 0.8 : 0));
    else onProgress(0);
  }, [now, sit, step, breath, breathStart, onProgress]);

  const sitting = sit.state === 'settling' || sit.state === 'running' || sit.state === 'paused';
  const screenOn = sitting || step === 'breath';
  useEffect(() => (screenOn ? keepScreenOn() : undefined), [screenOn]);

  // A sit that runs to the end goes straight to the rating.
  useEffect(() => {
    if (sit.state === 'finished' && step === 'sit') {
      setSatSeconds(Math.round(satMs(sit, Date.now()) / 1000));
      setStep('rate');
    }
  }, [sit, step]);

  const pick = (key: keyof CheckIn, id: string) => {
    const c = { ...checkIn, [key]: checkIn[key] === id ? null : id } as CheckIn;
    setCheckIn(c);
    saveCheckIn(c);
  };

  const begin = () => {
    unlockAudio();
    if (breath) {
      setBreathStart(Date.now());
      setStep('breath');
    } else startSit();
  };
  const skipBreath = () => {
    setBreathSeconds(Math.round((Date.now() - breathStart) / 1000));
    startSit();
  };
  const endSit = () => {
    const s = stop(sit, Date.now());
    setSit(s);
    setSatSeconds(Math.round(satMs(s, Date.now()) / 1000));
    setStep('rate');
  };
  const finish = () =>
    onDone({
      seconds: satSeconds,
      guided: false,
      checkIn: touched ? checkIn : null,
      practice: practice.id,
      breathId,
      breathSeconds,
      rating,
    });

  if (step === 'checkin') {
    return (
      <div className="stage meditate meditate-checkin">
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
            <p className="rec-name">{stronger && breath ? breath.name : practice.name}</p>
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
          <button className="btn btn-primary btn-block" onClick={begin}>
            Begin
          </button>
        </div>
      </div>
    );
  }

  if (step === 'breath' && breath && guide) {
    const p = guide.phase;
    return (
      <div className="stage meditate meditate-breath">
        <div className="sit-body">
          <p className="breath-meta">
            {breath.name} · round {guide.round} of {breath.rounds}
          </p>
          <div className="breath-orb-wrap" aria-hidden="true">
            <div className="breath-orb" style={{ transform: `scale(${p.to ? 1 : 0.62})`, transitionDuration: `${p.seconds}s` }} />
          </div>
          <p className="breath-cue" aria-live="polite">
            {p.cue}
          </p>
          <p className="breath-pattern">{breath.pattern}</p>
          <p className="sit-hint">{breath.how}</p>
          <p className="breath-pattern">Then a bell, and your {minutes} minute sit.</p>
        </div>
        <div className="stage-foot">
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
      <div className="stage meditate meditate-rate">
        <div className="sit-body rate-body">
          <h2 className="checkin-title">{mins ? `${mins} minute${mins === 1 ? '' : 's'}. Well sat.` : 'Well sat.'}</h2>
          <p className="muted">{practice.name}</p>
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

  const left = remainingMs(sit, now);
  return (
    <div className="stage meditate" data-sitting={sitting || undefined}>
      <div className="sit-body">
        <button
          className="sit-ring"
          aria-label={sit.state === 'running' || sit.state === 'settling' ? 'Pause' : sit.state === 'paused' ? 'Resume' : undefined}
          disabled={sit.state === 'finished'}
          onClick={() => setSit(sit.state === 'paused' ? resume(sit, Date.now()) : pause(sit, Date.now()))}
        >
          <span className="sit-clock">{sit.state === 'settling' ? 'Settle in' : clock(left)}</span>
          <span className="muted small">
            {sit.state === 'paused' ? 'Paused · tap to go on' : `of ${minutes} min${sit.intervalMs ? ` · bell every ${sit.intervalMs / 60_000} min` : ''}`}
          </span>
        </button>
        <p className="sit-hint">{sit.state === 'paused' ? 'Paused' : practice.sit}</p>
      </div>
      <div className="stage-foot">
        <button className="btn btn-quiet" onClick={endSit}>
          End the sit
        </button>
      </div>
    </div>
  );
}
