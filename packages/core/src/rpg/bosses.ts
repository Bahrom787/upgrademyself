/**
 * Boss Battles. A boss stands for a big real event — an exam, an olympiad, a release.
 * Completed quests linked to it deal damage equal to their XP. When its health reaches
 * zero the boss can be finished off for a reward. A boss whose day has passed just leaves;
 * nothing is lost and it can be fought again.
 */
import { bossInputSchema, bossSchema, type Boss, type BossInput, type Quest } from '../model';
import type { StorageAdapter } from '../ports';
import { awardCredits, awardXp, type XpChange } from '../progression/ledger';
import { suggestCredits } from '../quests/rewards';
import { newId } from '../time';
import { addNotification } from './notifications';

export const BOSS_SIGILS = ['gate', 'tower', 'storm', 'maze', 'summit'] as const;

export interface BossView {
  boss: Boss;
  quests: Quest[];
  damage: number;
  hp: number;
  fraction: number;
  state: 'fighting' | 'ready' | 'defeated' | 'left';
  /** Reward for the final blow: a fifth of the boss's health, at most 2 000 XP. */
  xpReward: number;
}

export const bossReward = (boss: Pick<Boss, 'maxHp'>): number =>
  Math.min(2000, Math.round(boss.maxHp / 5));

export function buildBossViews(
  bosses: readonly Boss[],
  quests: readonly Quest[],
  today: string,
): BossView[] {
  return bosses.map((boss) => {
    const linked = quests.filter((quest) => quest.bossId === boss.id);
    const damage = linked
      .filter((quest) => quest.status === 'completed')
      .reduce((sum, quest) => sum + quest.xpReward, 0);
    const hp = Math.max(0, boss.maxHp - damage);
    return {
      boss,
      quests: linked,
      damage,
      hp,
      fraction: hp / boss.maxHp,
      state: boss.defeatedAt
        ? 'defeated'
        : hp === 0
          ? 'ready'
          : boss.deadline !== null && today > boss.deadline
            ? 'left'
            : 'fighting',
      xpReward: bossReward(boss),
    };
  });
}

export async function createBoss(
  storage: StorageAdapter,
  input: BossInput,
  now: Date,
): Promise<Boss> {
  const iso = now.toISOString();
  const boss = bossSchema.parse({
    ...bossInputSchema.parse(input),
    id: newId(),
    defeatedAt: null,
    xpTransactionId: null,
    currencyTransactionId: null,
    createdAt: iso,
    updatedAt: iso,
  });
  await storage.put('bosses', boss);
  return boss;
}

export async function updateBoss(
  storage: StorageAdapter,
  id: string,
  patch: Partial<BossInput>,
  now: Date,
): Promise<Boss> {
  return storage.transaction(async (tx) => {
    const current = await tx.get('bosses', id);
    if (!current) throw new Error(`Boss ${id} not found`);
    const next = bossSchema.parse({ ...current, ...patch, id, updatedAt: now.toISOString() });
    await tx.put('bosses', next);
    return next;
  });
}

/** Deletes a boss and unlinks its quests. Quests and earned XP stay. */
export async function deleteBoss(storage: StorageAdapter, id: string, now: Date): Promise<void> {
  await storage.transaction(async (tx) => {
    for (const quest of await tx.getAll('quests')) {
      if (quest.bossId === id) {
        await tx.put('quests', { ...quest, bossId: null, updatedAt: now.toISOString() });
      }
    }
    await tx.delete('bosses', id);
  });
}

export class BossStillStandingError extends Error {
  constructor(readonly hp: number) {
    super(`The boss still has ${hp} health`);
    this.name = 'BossStillStandingError';
  }
}

/** The final blow: pays the reward once, when the boss's health is at zero. */
export async function defeatBoss(
  storage: StorageAdapter,
  id: string,
  now: Date,
): Promise<{ boss: Boss; xp: XpChange | null }> {
  return storage.transaction(async (tx) => {
    const boss = await tx.get('bosses', id);
    if (!boss) throw new Error(`Boss ${id} not found`);
    if (boss.defeatedAt) return { boss, xp: null };
    const damage = (await tx.getAll('quests'))
      .filter((quest) => quest.bossId === id && quest.status === 'completed')
      .reduce((sum, quest) => sum + quest.xpReward, 0);
    if (damage < boss.maxHp) throw new BossStillStandingError(boss.maxHp - damage);

    const amount = bossReward(boss);
    const xp = await awardXp(tx, {
      amount,
      sourceKind: 'boss',
      sourceId: boss.id,
      idempotencyKey: `boss:${boss.id}`,
      attribute: 'wisdom',
      classId: null,
      skillIds: [],
      note: boss.name,
      now,
    });
    const credits = await awardCredits(tx, {
      amount: suggestCredits(amount),
      sourceKind: 'boss',
      sourceId: boss.id,
      idempotencyKey: `boss:${boss.id}`,
      note: boss.name,
      now,
    });
    const next: Boss = {
      ...boss,
      defeatedAt: now.toISOString(),
      xpTransactionId: xp.transaction.id,
      currencyTransactionId: credits.transaction.id,
      updatedAt: now.toISOString(),
    };
    await tx.put('bosses', next);
    await addNotification(tx, { kind: 'boss', title: boss.name, link: '/bosses' }, now);
    return { boss: next, xp };
  });
}
