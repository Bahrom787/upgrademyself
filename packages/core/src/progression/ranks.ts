export interface Rank {
  id: string;
  minLevel: number;
}

/** Base ranks. Ordered by minLevel ascending. */
export const DEFAULT_RANKS: readonly Rank[] = [
  { id: 'E', minLevel: 1 },
  { id: 'D', minLevel: 10 },
  { id: 'C', minLevel: 20 },
  { id: 'B', minLevel: 30 },
  { id: 'A', minLevel: 40 },
  { id: 'S', minLevel: 60 },
  { id: 'SS', minLevel: 80 },
  { id: 'SSS', minLevel: 100 },
];

export function rankForLevel(level: number, ranks: readonly Rank[] = DEFAULT_RANKS): Rank {
  const sorted = [...ranks].sort((a, b) => a.minLevel - b.minLevel);
  const first = sorted[0];
  if (!first) throw new Error('Rank table is empty');
  let current = first;
  for (const rank of sorted) {
    if (level >= rank.minLevel) current = rank;
  }
  return current;
}

/** The rank after the current one, or null at the top. */
export function nextRank(level: number, ranks: readonly Rank[] = DEFAULT_RANKS): Rank | null {
  const sorted = [...ranks].sort((a, b) => a.minLevel - b.minLevel);
  return sorted.find((rank) => rank.minLevel > level) ?? null;
}
