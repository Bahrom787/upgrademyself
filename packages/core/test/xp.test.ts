import { describe, expect, it } from 'vitest';
import {
  DEFAULT_RANKS,
  levelProgress,
  nextRank,
  rankForLevel,
  skillPointsEarned,
  suggestCredits,
  suggestXp,
  totalXpForLevel,
  xpRequiredForLevel,
  REWARD_RANGES,
  DIFFICULTIES,
} from '../src';

describe('XP formula', () => {
  it('matches round(1000 × level^1.35) by default', () => {
    expect(xpRequiredForLevel(1)).toBe(1000);
    expect(xpRequiredForLevel(2)).toBe(Math.round(1000 * 2 ** 1.35));
    expect(xpRequiredForLevel(2)).toBe(2549);
    expect(xpRequiredForLevel(10)).toBe(22387);
  });

  it('accepts a custom formula and falls back to the default for a broken one', () => {
    expect(xpRequiredForLevel(3, { base: 100, exponent: 2 })).toBe(900);
    expect(xpRequiredForLevel(1, { base: Number.NaN, exponent: 1 })).toBe(1000);
    expect(xpRequiredForLevel(1, { base: 0, exponent: 1 })).toBe(1000);
  });

  it('rejects invalid levels', () => {
    expect(() => xpRequiredForLevel(0)).toThrow(RangeError);
    expect(() => xpRequiredForLevel(1.5)).toThrow(RangeError);
  });
});

describe('levelProgress', () => {
  it('starts at level 1 with no XP', () => {
    expect(levelProgress(0)).toMatchObject({ level: 1, xpIntoLevel: 0, xpForNextLevel: 1000 });
  });

  it('levels up exactly at the threshold', () => {
    expect(levelProgress(999).level).toBe(1);
    expect(levelProgress(1000)).toMatchObject({ level: 2, xpIntoLevel: 0 });
  });

  it('crosses several levels at once', () => {
    const total = 1000 + 2549 + 4407 + 10; // levels 1→4 plus 10 XP
    expect(xpRequiredForLevel(3)).toBe(4407);
    expect(levelProgress(total)).toMatchObject({ level: 4, xpIntoLevel: 10 });
  });

  it('is the inverse of totalXpForLevel', () => {
    for (const level of [1, 2, 5, 10, 25, 60, 100]) {
      const total = totalXpForLevel(level);
      expect(levelProgress(total).level).toBe(level);
      if (total > 0) expect(levelProgress(total - 1).level).toBe(level - 1);
    }
  });

  it('treats negative or broken totals as zero', () => {
    expect(levelProgress(-50).level).toBe(1);
    expect(levelProgress(Number.NaN).totalXp).toBe(0);
  });

  it('keeps fraction between 0 and 1', () => {
    for (const xp of [0, 1, 500, 999, 1000, 123456]) {
      const { fraction } = levelProgress(xp);
      expect(fraction).toBeGreaterThanOrEqual(0);
      expect(fraction).toBeLessThan(1);
    }
  });
});

describe('ranks', () => {
  it('maps levels to the base ranks', () => {
    const cases: [number, string][] = [
      [1, 'E'],
      [9, 'E'],
      [10, 'D'],
      [19, 'D'],
      [20, 'C'],
      [29, 'C'],
      [30, 'B'],
      [39, 'B'],
      [40, 'A'],
      [59, 'A'],
      [60, 'S'],
      [79, 'S'],
      [80, 'SS'],
      [99, 'SS'],
      [100, 'SSS'],
      [250, 'SSS'],
    ];
    for (const [level, rank] of cases) expect(rankForLevel(level).id).toBe(rank);
  });

  it('knows the next rank', () => {
    expect(nextRank(1)?.id).toBe('D');
    expect(nextRank(59)?.id).toBe('S');
    expect(nextRank(100)).toBeNull();
    expect(DEFAULT_RANKS).toHaveLength(8);
  });
});

describe('rewards', () => {
  it('keeps suggestions inside the difficulty range', () => {
    for (const difficulty of DIFFICULTIES) {
      const { min, max } = REWARD_RANGES[difficulty];
      for (const estimate of [null, 1, 15, 60, 180, 1440]) {
        const xp = suggestXp(difficulty, estimate);
        expect(xp).toBeGreaterThanOrEqual(min);
        expect(xp).toBeLessThanOrEqual(max);
      }
    }
  });

  it('scales with the time estimate', () => {
    expect(suggestXp('hard', 15)).toBe(100);
    expect(suggestXp('hard', 180)).toBe(250);
    expect(suggestXp('hard', 90)).toBeGreaterThan(suggestXp('hard', 30));
  });

  it('derives credits and skill points', () => {
    expect(suggestCredits(100)).toBe(20);
    expect(skillPointsEarned(1, 1)).toBe(0);
    expect(skillPointsEarned(5, 2)).toBe(8);
  });
});
