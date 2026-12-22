import { Lock } from 'lucide-react';
import type { SkillView } from '@system/core';

/** Circular level indicator: the ring fills toward the next level. */
export function SkillRing({ view, size = 44 }: { view: SkillView; size?: number }) {
  const radius = 16;
  const circumference = 2 * Math.PI * radius;
  const locked = view.state === 'locked';
  return (
    <span className="relative inline-flex shrink-0" style={{ width: size, height: size }}>
      <svg viewBox="0 0 40 40" className="h-full w-full -rotate-90" aria-hidden="true">
        <circle cx="20" cy="20" r={radius} fill="none" stroke="var(--sys-line)" strokeWidth="3" />
        <circle
          cx="20"
          cy="20"
          r={radius}
          fill="none"
          stroke={view.state === 'active' ? 'var(--sys-primary)' : 'transparent'}
          strokeWidth="3"
          strokeLinecap="round"
          strokeDasharray={`${view.progress.fraction * circumference} ${circumference}`}
          style={{
            transition:
              'stroke-dasharray calc(600ms * var(--sys-motion)) cubic-bezier(0.22,1,0.36,1)',
          }}
        />
      </svg>
      <span className="absolute inset-0 flex items-center justify-center font-display text-sm font-semibold tabular-nums">
        {locked ? (
          <Lock className="h-3.5 w-3.5 text-muted" aria-hidden="true" />
        ) : (
          view.progress.level
        )}
      </span>
    </span>
  );
}
