import type { AppSettings, Character, XpTransaction } from '../model';
import { formulaFromSettings } from '../settings';
import { nextRank, rankForLevel, type Rank } from './ranks';
import { CLASS_XP_FORMULA, levelProgress, skillPointsEarned, type LevelProgress } from './xp';

export interface PlayerSnapshot {
  character: Character;
  progress: LevelProgress;
  rank: Rank;
  nextRank: Rank | null;
  skillPoints: { earned: number; spent: number; available: number };
}

export function playerSnapshot(character: Character, settings: AppSettings): PlayerSnapshot {
  const progress = levelProgress(character.totalXp, formulaFromSettings(settings));
  const earned = skillPointsEarned(progress.level, settings.progression.skillPointsPerLevel);
  return {
    character,
    progress,
    rank: rankForLevel(progress.level),
    nextRank: nextRank(progress.level),
    skillPoints: {
      earned,
      spent: character.skillPointsSpent,
      available: Math.max(0, earned - character.skillPointsSpent),
    },
  };
}

export interface LedgerStats {
  /** Net XP per attribute id. Reversals cancel the awards they reverse. */
  byAttribute: Record<string, number>;
  /** Net XP per class id. */
  byClass: Record<string, number>;
  total: number;
}

/**
 * Game attributes and class XP are derived from the ledger, never stored.
 * They describe completed in-game work — not the person.
 */
export function deriveLedgerStats(ledger: readonly XpTransaction[]): LedgerStats {
  const stats: LedgerStats = { byAttribute: {}, byClass: {}, total: 0 };
  for (const entry of ledger) {
    stats.total += entry.amount;
    if (entry.attribute) {
      stats.byAttribute[entry.attribute] = (stats.byAttribute[entry.attribute] ?? 0) + entry.amount;
    }
    if (entry.classId) {
      stats.byClass[entry.classId] = (stats.byClass[entry.classId] ?? 0) + entry.amount;
    }
  }
  return stats;
}

/** Attribute points shown in the profile: one point per 50 XP earned in that attribute. */
export function attributePoints(xp: number): number {
  return Math.floor(Math.max(0, xp) / 50);
}

export function classProgress(xp: number): LevelProgress {
  return levelProgress(Math.max(0, xp), CLASS_XP_FORMULA);
}

/** Class titles, unlocked by class level. Purely cosmetic. */
export const CLASS_TITLE_TIERS = [
  { id: 'novice', level: 2 },
  { id: 'adept', level: 5 },
  { id: 'expert', level: 10 },
  { id: 'master', level: 20 },
] as const;
export type ClassTitleTier = (typeof CLASS_TITLE_TIERS)[number];

export function classTitleTiers(classXp: number): {
  unlocked: ClassTitleTier[];
  next: ClassTitleTier | null;
} {
  const { level } = classProgress(classXp);
  return {
    unlocked: CLASS_TITLE_TIERS.filter((tier) => level >= tier.level),
    next: CLASS_TITLE_TIERS.find((tier) => level < tier.level) ?? null,
  };
}
