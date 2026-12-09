import React from 'react';
import { House } from 'lucide-react';
import { PilotFeedbackButton } from '@/components/feedback/PilotFeedback';

type SessionOrientationProps = {
  currentIndex: number;
  plannedCount: number;
  answeredCount: number;
  scopeLabel: string;
  isTailored: boolean;
  isDemo?: boolean;
  onExit: () => void;
  questionId?: string;
};

export function SessionOrientation({
  currentIndex,
  plannedCount,
  answeredCount,
  scopeLabel,
  isTailored,
  isDemo = false,
  onExit,
  questionId,
}: SessionOrientationProps) {
  const current = Math.min(Math.max(1, currentIndex + 1), Math.max(1, plannedCount));
  const progress = Math.min(100, Math.max(0, (currentIndex / Math.max(1, plannedCount)) * 100));

  return (
    <div className="studyedit-session-spine" aria-label="Session progress">
      <div className="studyedit-session-spine-row">
        <button type="button" onClick={onExit} className="studyedit-session-icon" aria-label="Go to Home" title="Go to Home">
          <House className="h-4 w-4" />
        </button>
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-3">
            <span>Case {current} of {plannedCount}</span>
            <span>{answeredCount > 0 ? `${answeredCount} assessed` : 'UKMLA AKT'}</span>
          </div>
          <div className="studyedit-session-progress" aria-hidden="true"><span style={{ width: `${progress}%` }} /></div>
          <div className="studyedit-session-scope" title={isDemo ? 'Demo cases' : scopeLabel}>
            <span className={`studyedit-session-scope-dot ${isTailored ? 'is-tailored' : ''}`} aria-hidden="true" />
            <span className="truncate">{isDemo ? 'Demo cases' : scopeLabel}</span>
            {!isDemo && <span className="studyedit-session-scope-note">Study Edit adapts within this focus</span>}
          </div>
        </div>
        <PilotFeedbackButton context={{ source: 'practice', questionId, answeredCount, caseCount: plannedCount }} />
      </div>
    </div>
  );
}
