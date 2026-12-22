/** Things unlocked with skill points that are drawn: sigil frames and collectible emblems. */
import type { ReactNode } from 'react';
import { cn } from './cn';

/** A decoration around the level sigil. `children` is the sigil itself. */
export function SigilFrame({ frame, children }: { frame: string | null; children: ReactNode }) {
  if (!frame) return <>{children}</>;
  return (
    <span className="relative inline-flex shrink-0" data-frame={frame}>
      {children}
      <svg
        viewBox="0 0 100 100"
        className="pointer-events-none absolute -inset-[9%] h-[118%] w-[118%]"
        fill="none"
        aria-hidden="true"
      >
        {frame === 'hex' && (
          <>
            <path
              d="M50 3 90.7 26.5v47L50 97 9.3 73.5v-47Z"
              stroke="var(--sys-primary)"
              strokeWidth="1"
              opacity="0.9"
            />
            <path
              d="M50 8.5 86 29.3v41.4L50 91.5 14 70.7V29.3Z"
              stroke="var(--sys-accent)"
              strokeWidth="0.6"
              strokeDasharray="3 3"
            />
          </>
        )}
        {frame === 'circuit' && (
          <>
            <circle cx="50" cy="50" r="46" stroke="var(--sys-line)" strokeWidth="0.8" />
            {Array.from({ length: 12 }, (_, index) => {
              const angle = (index / 12) * Math.PI * 2;
              const x = 50 + Math.cos(angle) * 46;
              const y = 50 + Math.sin(angle) * 46;
              return (
                <g key={index}>
                  <line
                    x1={50 + Math.cos(angle) * 41}
                    y1={50 + Math.sin(angle) * 41}
                    x2={x}
                    y2={y}
                    stroke="var(--sys-primary)"
                    strokeWidth="1"
                  />
                  <circle cx={x} cy={y} r={index % 3 === 0 ? 1.8 : 1} fill="var(--sys-primary)" />
                </g>
              );
            })}
          </>
        )}
        {frame === 'aurora' && (
          <>
            <defs>
              <linearGradient id="frame-aurora" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0" stopColor="var(--sys-success)" />
                <stop offset="0.5" stopColor="var(--sys-primary)" />
                <stop offset="1" stopColor="var(--sys-accent)" />
              </linearGradient>
            </defs>
            <circle cx="50" cy="50" r="46" stroke="url(#frame-aurora)" strokeWidth="2.2" />
            <circle
              cx="50"
              cy="50"
              r="49"
              stroke="url(#frame-aurora)"
              strokeWidth="0.5"
              opacity="0.6"
            />
          </>
        )}
        {frame === 'bracket' && (
          <g stroke="var(--sys-warn)" strokeWidth="1.6" strokeLinecap="round">
            <path d="M4 22V4h18M78 4h18v18M96 78v18H78M22 96H4V78" />
            <path d="M50 1v6M50 93v6M1 50h6M93 50h6" strokeWidth="1" />
          </g>
        )}
      </svg>
    </span>
  );
}

const GLYPHS: Record<string, ReactNode> = {
  comet: (
    <>
      <circle cx="30" cy="18" r="6" />
      <path d="M25 22 6 42M27 25 14 44M22 20 8 30" />
    </>
  ),
  lotus: (
    <>
      <path d="M24 40c-8-6-8-18 0-30 8 12 8 24 0 30Z" />
      <path d="M24 40C12 40 6 32 6 22c8 2 14 8 18 18ZM24 40c12 0 18-8 18-18-8 2-14 8-18 18Z" />
    </>
  ),
  gate: (
    <>
      <path d="M6 14h36M10 14v28M38 14v28M4 8c8 3 32 3 40 0" />
      <path d="M10 22h28" />
    </>
  ),
  compass: (
    <>
      <circle cx="24" cy="24" r="18" />
      <path d="m24 10 5 14-5 14-5-14Z" />
      <path d="M24 2v4M24 42v4M2 24h4M42 24h4" />
    </>
  ),
  flame: (
    <>
      <path d="M24 44c-10 0-15-7-15-15 0-7 5-10 7-17 4 3 5 7 5 10 3-4 4-10 3-18 9 6 15 15 15 25 0 8-5 15-15 15Z" />
      <path d="M24 44c-4 0-6-3-6-7s3-6 6-11c3 5 6 7 6 11s-2 7-6 7Z" />
    </>
  ),
  crane: (
    <>
      <path d="M6 30c8-2 12-8 14-16 2 6 6 10 14 10l8-4-6 10c-4 6-10 8-16 8-6 0-10-3-14-8Z" />
      <path d="M20 14 16 4M34 24l8 2" />
    </>
  ),
};

/** A collectible emblem. Locked ones are drawn as a faint outline. */
export function Emblem({
  id,
  locked,
  size = 56,
  className,
}: {
  id: string;
  locked?: boolean;
  size?: number;
  className?: string;
}) {
  return (
    <svg
      viewBox="0 0 48 48"
      width={size}
      height={size}
      fill="none"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={cn(locked ? 'text-line' : 'text-primary', className)}
      stroke="currentColor"
      style={
        locked
          ? undefined
          : { filter: 'drop-shadow(0 0 calc(5px * var(--sys-glow)) var(--sys-primary))' }
      }
      aria-hidden="true"
    >
      {GLYPHS[id] ?? <circle cx="24" cy="24" r="16" />}
    </svg>
  );
}
