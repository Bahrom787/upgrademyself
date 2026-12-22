/**
 * XP maths. Pure functions, no storage.
 *
 * XP needed to go from `level` to `level + 1`:  round(base × level^exponent)
 * Default: round(1000 × level^1.35).
 */

export interface XpFormula {
  base: number;
  exponent: number;
}

export const DEFAULT_XP_FORMULA: XpFormula = { base: 1000, exponent: 1.35 };

/** Class levels use the same curve with a gentler base. */
export const CLASS_XP_FORMULA: XpFormula = { base: 500, exponent: 1.25 };

export const MAX_LEVEL = 999;

export function isValidFormula(formula: XpFormula): boolean {
  return (
    Number.isFinite(formula.base) &&
    Number.isFinite(formula.exponent) &&
    formula.base >= 1 &&
    formula.exponent >= 0 &&
    formula.exponent <= 3
  );
}

/** XP required to advance from `level` to `level + 1`. Always at least 1. */
export function xpRequiredForLevel(level: number, formula: XpFormula = DEFAULT_XP_FORMULA): number {
  if (!Number.isInteger(level) || level < 1) {
    throw new RangeError(`Level must be a positive integer, got ${level}`);
  }
  const safe = isValidFormula(formula) ? formula : DEFAULT_XP_FORMULA;
  return Math.max(1, Math.round(safe.base * Math.pow(level, safe.exponent)));
}

export interface LevelProgress {
  level: number;
  /** XP accumulated inside the current level. */
  xpIntoLevel: number;
  /** XP needed to finish the current level. */
  xpForNextLevel: number;
  /** 0…1 */
  fraction: number;
  totalXp: number;
}

/** Converts a lifetime XP total into a level and progress within that level. */
export function levelProgress(
  totalXp: number,
  formula: XpFormula = DEFAULT_XP_FORMULA,
): LevelProgress {
  const total = Math.max(0, Math.floor(Number.isFinite(totalXp) ? totalXp : 0));
  let level = 1;
  let remaining = total;
  let needed = xpRequiredForLevel(level, formula);
  while (remaining >= needed && level < MAX_LEVEL) {
    remaining -= needed;
    level += 1;
    needed = xpRequiredForLevel(level, formula);
  }
  const xpIntoLevel = Math.min(remaining, needed);
  return {
    level,
    xpIntoLevel,
    xpForNextLevel: needed,
    fraction: needed > 0 ? xpIntoLevel / needed : 0,
    totalXp: total,
  };
}

/** Lifetime XP at which `level` is reached. */
export function totalXpForLevel(level: number, formula: XpFormula = DEFAULT_XP_FORMULA): number {
  let total = 0;
  for (let current = 1; current < level; current += 1) {
    total += xpRequiredForLevel(current, formula);
  }
  return total;
}

export function skillPointsEarned(level: number, pointsPerLevel: number): number {
  return Math.max(0, level - 1) * Math.max(0, pointsPerLevel);
}
