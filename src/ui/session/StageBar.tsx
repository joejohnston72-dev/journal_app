import type { ReactNode } from 'react';
import { Icon } from '../icons';
import { STAGE_LABEL, stageBar, type FirstPath, type Stage } from '../../session/plan';

/** RIT-1: First Light's stage bar. Five thin segments; the current one fills as it goes. */
export function StageBar({ stage, progress, first, detail, status, onLeave, onSkip }: { stage: Stage; progress: number; first?: FirstPath; detail?: string; status?: ReactNode; onLeave: () => void; onSkip?: () => void }) {
  const segs = stageBar(stage, progress, first);
  return (
    <div className="stage-head">
      <div className="stage-bar" role="progressbar" aria-label="Session" aria-valuemin={1} aria-valuemax={6} aria-valuenow={segs.findIndex((s) => s.stage === stage) + 1} aria-valuetext={STAGE_LABEL[stage]}>
        {segs.map((s) => (
          <span key={s.stage} className="stage-seg">
            <span className="stage-fill" style={{ transform: `scaleX(${s.fill})` }} />
          </span>
        ))}
      </div>
      <div className="stage-row">
        <span className="stage-name">{detail ?? STAGE_LABEL[stage]}</span>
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
