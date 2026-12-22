/**
 * Skill progression, derived from the XP ledger.
 *
 * A quest's XP is shared equally between the skills it is linked to. Skill levels start
 * at 0 ("not started") and never decrease on their own — only undoing a quest takes its
 * XP back.
 */
import type { Skill, XpTransaction } from '../model';
import { levelProgress, type XpFormula } from '../progression/xp';

/** XP to go from skill level n to n + 1: round(100 × (n + 1)^1.3). */
export const SKILL_XP_FORMULA: XpFormula = { base: 100, exponent: 1.3 };

export interface SkillProgress {
  /** 0 = not started. */
  level: number;
  xpIntoLevel: number;
  xpForNextLevel: number;
  fraction: number;
  totalXp: number;
}

export function skillProgress(xp: number): SkillProgress {
  const progress = levelProgress(Math.max(0, Math.floor(xp)), SKILL_XP_FORMULA);
  return { ...progress, level: progress.level - 1 };
}

/** Net XP per skill id. Reversals cancel the awards they reverse. */
export function deriveSkillXp(ledger: readonly XpTransaction[]): Record<string, number> {
  const totals: Record<string, number> = {};
  for (const entry of ledger) {
    const skillIds = entry.skillIds ?? [];
    if (skillIds.length === 0) continue;
    const share = entry.amount / skillIds.length;
    for (const id of skillIds) totals[id] = (totals[id] ?? 0) + share;
  }
  return totals;
}

export type SkillState = 'locked' | 'available' | 'active';

export interface SkillView {
  skill: Skill;
  progress: SkillProgress;
  /**
   * locked    — some recommended prerequisites are below level 1 and the skill has no XP;
   * available — ready to start;
   * active    — has earned XP. Real work always counts, whatever the prerequisites say.
   */
  state: SkillState;
  unmetPrerequisites: Skill[];
}

export function buildSkillViews(
  skills: readonly Skill[],
  ledger: readonly XpTransaction[],
): SkillView[] {
  const xp = deriveSkillXp(ledger);
  const byId = new Map(skills.map((skill) => [skill.id, skill]));
  const progressOf = (id: string): SkillProgress => skillProgress(xp[id] ?? 0);

  return skills.map((skill) => {
    const progress = progressOf(skill.id);
    const unmetPrerequisites = skill.prerequisiteIds
      .map((id) => byId.get(id))
      .filter((item): item is Skill => item !== undefined && progressOf(item.id).level < 1);
    const state: SkillState =
      progress.totalXp > 0 ? 'active' : unmetPrerequisites.length > 0 ? 'locked' : 'available';
    return { skill, progress, state, unmetPrerequisites };
  });
}

/** Ledger entries that contributed to a skill, newest first, with that skill's share. */
export function skillHistory(
  skillId: string,
  ledger: readonly XpTransaction[],
): { entry: XpTransaction; share: number }[] {
  return ledger
    .filter((entry) => (entry.skillIds ?? []).includes(skillId))
    .map((entry) => ({ entry, share: entry.amount / entry.skillIds.length }))
    .sort((a, b) => b.entry.createdAt.localeCompare(a.entry.createdAt));
}
