import { cn } from './cn';

/** Rank palettes. SSS uses a gradient (see RankBadge). */
export const RANK_COLORS: Record<string, string> = {
  E: '#9aa7c7',
  D: '#5ee6b0',
  C: '#4cc2ff',
  B: '#9d7dff',
  A: '#ffc46b',
  S: '#ff6b81',
  SS: '#ff5fd6',
  SSS: '#ffe27a',
};

export function rankColor(rankId: string): string {
  return RANK_COLORS[rankId] ?? RANK_COLORS.E!;
}

/** Rank colour nudged toward the text colour, so it stays readable on light themes too. */
function rankInk(rankId: string): string {
  return `color-mix(in srgb, ${rankColor(rankId)} 62%, var(--sys-fg))`;
}

const HEX = 'M50 4 89.8 27v46L50 96 10.2 73V27Z';

export function RankBadge({ rankId, className }: { rankId: string; className?: string }) {
  const color = rankInk(rankId);
  return (
    <span
      className={cn(
        'inline-flex h-7 min-w-9 items-center justify-center px-2 font-display text-sm font-bold',
        className,
      )}
      style={{
        color,
        border: `1px solid ${color}`,
        clipPath:
          'polygon(8px 0, 100% 0, 100% calc(100% - 8px), calc(100% - 8px) 100%, 0 100%, 0 8px)',
        background:
          rankId === 'SSS'
            ? 'linear-gradient(120deg, rgb(255 226 122 / 0.22), rgb(255 95 214 / 0.22), rgb(76 194 255 / 0.22))'
            : `color-mix(in srgb, ${color} 14%, transparent)`,
      }}
    >
      {rankId}
    </span>
  );
}

/** The level core: a hexagonal frame whose ring fills with progress to the next level. */
export function LevelSigil({
  level,
  fraction,
  rankId,
  size = 132,
  label,
}: {
  level: number;
  fraction: number;
  rankId: string;
  size?: number;
  label: string;
}) {
  const color = rankColor(rankId);
  const perimeter = 276; // length of the hexagon path in viewBox units
  const filled = Math.max(0, Math.min(1, fraction)) * perimeter;
  return (
    <div
      className="relative shrink-0"
      style={{ width: size, height: size }}
      role="img"
      aria-label={label}
    >
      <svg viewBox="0 0 100 100" className="h-full w-full overflow-visible">
        <path
          d={HEX}
          fill="var(--sys-bg-deep)"
          fillOpacity="0.7"
          stroke="var(--sys-line)"
          strokeWidth="3"
        />
        <path
          d={HEX}
          fill="none"
          stroke="var(--sys-primary)"
          strokeWidth="3"
          strokeLinecap="round"
          strokeDasharray={`${filled} ${perimeter}`}
          style={{
            filter: 'drop-shadow(0 0 calc(5px * var(--sys-glow)) var(--sys-primary))',
            transition:
              'stroke-dasharray calc(700ms * var(--sys-motion)) cubic-bezier(0.22,1,0.36,1)',
          }}
        />
        <path
          d="M50 16 79.4 33v34L50 84 20.6 67V33Z"
          fill="none"
          stroke={color}
          strokeWidth="1"
          strokeOpacity="0.55"
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center leading-none">
        <span
          className="glow-text font-display font-bold tabular-nums"
          style={{ fontSize: size * (level > 99 ? 0.26 : 0.34) }}
        >
          {level}
        </span>
      </div>
    </div>
  );
}

/** Six original geometric avatar glyphs. */
const GLYPHS: Record<string, string[]> = {
  'sigil-1': ['M50 22 74 64H26Z', 'M50 78 38 58h24Z'],
  'sigil-2': ['M50 20 78 50 50 80 22 50Z', 'M50 36 64 50 50 64 36 50Z'],
  'sigil-3': ['M26 30h48v10H26Z', 'M26 45h48v10H26Z', 'M26 60h30v10H26Z'],
  'sigil-4': ['M50 20a30 30 0 1 0 .01 0Zm0 14a16 16 0 1 1-.01 0Z', 'M46 20h8v60h-8Z'],
  'sigil-5': ['M24 70 50 22l26 48H62L50 46 38 70Z'],
  'sigil-6': [
    'M30 28h14v14H30ZM56 28h14v14H56ZM30 54h14v14H30ZM56 54h14v14H56Z',
    'M44 42h12v12H44Z',
  ],
};

export function Avatar({
  avatarId,
  size = 56,
  className,
}: {
  avatarId: string;
  size?: number;
  className?: string;
}) {
  const paths = GLYPHS[avatarId] ?? GLYPHS['sigil-1']!;
  return (
    <svg
      viewBox="0 0 100 100"
      width={size}
      height={size}
      className={cn('shrink-0', className)}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={`avatar-${avatarId}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="var(--sys-primary)" />
          <stop offset="1" stopColor="var(--sys-accent)" />
        </linearGradient>
      </defs>
      <path d={HEX} fill="var(--sys-bg-deep)" stroke="var(--sys-line)" strokeWidth="3" />
      {paths.map((d) => (
        <path key={d} d={d} fill={`url(#avatar-${avatarId})`} fillRule="evenodd" />
      ))}
    </svg>
  );
}

export function BrandMark({ size = 28 }: { size?: number }) {
  return (
    <svg viewBox="0 0 64 64" width={size} height={size} aria-hidden="true" className="shrink-0">
      <path
        d="M32 5 55.4 18.5v27L32 59 8.6 45.5v-27Z"
        fill="none"
        stroke="var(--sys-primary)"
        strokeWidth="3"
      />
      <path d="M32 19 43.3 25.5v13L32 45 20.7 38.5v-13Z" fill="var(--sys-accent)" />
    </svg>
  );
}
