import type { Difficulty } from '../model';

export interface RewardRange {
  min: number;
  max: number;
}

/** Base XP ranges per difficulty. Suggestions only — every quest's reward is editable. */
export const REWARD_RANGES: Readonly<Record<Difficulty, RewardRange>> = {
  easy: { min: 25, max: 50 },
  normal: { min: 50, max: 100 },
  hard: { min: 100, max: 250 },
  expert: { min: 250, max: 500 },
  legendary: { min: 500, max: 1500 },
};

const SHORT_TASK_MINUTES = 15;
const LONG_TASK_MINUTES = 180;

/**
 * Suggests an XP reward inside the difficulty's range, scaled by the time estimate so the
 * reward stays proportionate to the real task. Without an estimate: the lower third.
 */
export function suggestXp(difficulty: Difficulty, estimateMinutes: number | null): number {
  const { min, max } = REWARD_RANGES[difficulty];
  const position =
    estimateMinutes === null
      ? 1 / 3
      : Math.min(
          1,
          Math.max(
            0,
            (estimateMinutes - SHORT_TASK_MINUTES) / (LONG_TASK_MINUTES - SHORT_TASK_MINUTES),
          ),
        );
  return Math.round((min + (max - min) * position) / 5) * 5;
}

/** System Credits suggested alongside an XP reward. */
export function suggestCredits(xp: number): number {
  return Math.round(Math.max(0, xp) / 5);
}
