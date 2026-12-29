import type { ReactNode } from 'react';
import { Icon } from '../icons';
import { STAGE_LABEL, stageBar, type FirstPath, type Stage } from '../../session/plan';
import { STAGE_TONE } from '../../session/tone';

interface Props {
  stage: Stage;
  progress: number;
  first?: FirstPath;
  /** What this part is, e.g. "Breathe". */
  detail?: string;
  /** What follows, e.g. "Next: sit, 10 min". */
  next?: string;
  status?: ReactNode;
  /** While you breathe or sit, everything up here dims. */
  quiet?: boolean;
  onBack?: () => void;
  onLeave: () => void;
  onSkip?: () => void;
}

/**
 * RIT-1: the stage bar. Five named segments, each in its own colour; the
 * current one fills as it goes. Below: where you are, what's next, a way back.
 */
export function StageBar({ stage, progress, first, detail, next, status, quiet, onBack, onLeave, onSkip }: Props) {
  const segs = stageBar(stage, progress, first);
  const at = segs.findIndex((s) => s.stage === stage) + 1;
  return (
    <div className="stage-head" data-quiet={quiet || undefined}>
      <div className="stage-bar" role="progressbar" aria-label="Session" aria-valuemin={1} aria-valuemax={segs.length} aria-valuenow={at} aria-valuetext={STAGE_LABEL[stage]}>
        {segs.map((s) => (
          <span key={s.stage} className="stage-part" data-tone={STAGE_TONE[s.stage]} data-now={s.stage === stage || undefined}>
            <span className="stage-seg">
              <span className="stage-fill" style={{ transform: `scaleX(${s.fill})` }} />
            </span>
            <span className="stage-label">{STAGE_LABEL[s.stage]}</span>
          </span>
        ))}
      </div>
      <div className="stage-row">
        <button className="icon-btn stage-back" onClick={onBack} aria-label="Back" disabled={!onBack}>
          <Icon name="back" size={18} />
        </button>
        <span className="stage-where">
          <span className="stage-name">{detail ?? STAGE_LABEL[stage]}</span>
          {next && <span className="stage-next">{next}</span>}
        </span>
        <span className="stage-actions">
          {status}
          {onSkip && (
            <button className="btn btn-quiet small" onClick={onSkip}>
              Skip
            </button>
          )}
          <button className="icon-btn stage-leave" onClick={onLeave} aria-label="Leave session">
            <Icon name="close" size={18} />
          </button>
        </span>
      </div>
    </div>
  );
}
