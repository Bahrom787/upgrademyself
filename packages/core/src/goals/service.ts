/**
 * Goals: long- and short-term outcomes that quests work toward.
 * Progress is derived from milestones, linked quests and sub-goals; reaching a goal is a
 * deliberate action by the user and may grant a reward once.
 */
import {
  goalInputSchema,
  goalSchema,
  type Goal,
  type GoalInput,
  type GoalStatus,
  type Quest,
} from '../model';
import type { StorageAdapter } from '../ports';
import {
  awardCredits,
  awardXp,
  reverseCredits,
  reverseXp,
  type XpChange,
} from '../progression/ledger';
import { newId } from '../time';

export class GoalNotFoundError extends Error {
  constructor(id: string) {
    super(`Goal ${id} not found`);
    this.name = 'GoalNotFoundError';
  }
}

export class GoalCycleError extends Error {
  constructor() {
    super('A goal cannot be a step toward itself');
    this.name = 'GoalCycleError';
  }
}

/** A quest counts as done for progress once it was completed (at least once, if recurring). */
export function questCounted(quest: Quest): boolean {
  return quest.recurrence === 'none'
    ? quest.status === 'completed'
    : quest.lastCompletedPeriod !== null;
}

export interface Progress {
  done: number;
  total: number;
  /** 0…1 */
  fraction: number;
}

/** Milestones, linked quests and sub-goals each count as one unit. */
export function goalProgress(
  goal: Goal,
  quests: readonly Quest[],
  goals: readonly Goal[],
): Progress {
  const linked = quests.filter((quest) => quest.goalId === goal.id && quest.status !== 'archived');
  const children = goals.filter((item) => item.parentId === goal.id && item.status !== 'archived');
  const total = goal.milestones.length + linked.length + children.length;
  const done =
    goal.milestones.filter((milestone) => milestone.done).length +
    linked.filter(questCounted).length +
    children.filter((item) => item.status === 'achieved').length;
  if (total === 0) return { done: 0, total: 0, fraction: goal.status === 'achieved' ? 1 : 0 };
  return { done, total, fraction: done / total };
}

function assertNoCycle(goalId: string, parentId: string | null, goals: readonly Goal[]): void {
  const byId = new Map(goals.map((goal) => [goal.id, goal]));
  const seen = new Set<string>();
  let cursor = parentId;
  while (cursor) {
    if (cursor === goalId || seen.has(cursor)) throw new GoalCycleError();
    seen.add(cursor);
    cursor = byId.get(cursor)?.parentId ?? null;
  }
}

export async function createGoal(
  storage: StorageAdapter,
  input: GoalInput,
  now: Date,
): Promise<Goal> {
  const clean = goalInputSchema.parse(input);
  return storage.transaction(async (tx) => {
    const iso = now.toISOString();
    const goals = await tx.getAll('goals');
    const parentId =
      clean.parentId && goals.some((g) => g.id === clean.parentId) ? clean.parentId : null;
    const goal: Goal = goalSchema.parse({
      ...clean,
      parentId,
      id: newId(),
      status: 'active',
      achievedAt: null,
      xpTransactionId: null,
      currencyTransactionId: null,
      createdAt: iso,
      updatedAt: iso,
    });
    await tx.put('goals', goal);
    return goal;
  });
}

export async function updateGoal(
  storage: StorageAdapter,
  id: string,
  patch: Partial<GoalInput> | ((current: Goal) => Partial<GoalInput>),
  now: Date,
): Promise<Goal> {
  return storage.transaction(async (tx) => {
    const current = await tx.get('goals', id);
    if (!current) throw new GoalNotFoundError(id);
    const changes = goalInputSchema
      .partial()
      .parse(typeof patch === 'function' ? patch(current) : patch);
    const goals = await tx.getAll('goals');
    const next: Goal = goalSchema.parse({ ...current, ...changes, updatedAt: now.toISOString() });
    if (next.parentId && !goals.some((goal) => goal.id === next.parentId)) next.parentId = null;
    assertNoCycle(id, next.parentId, goals);
    await tx.put('goals', next);
    return next;
  });
}

/** Pause, resume or archive. Reaching a goal goes through achieveGoal(). */
export async function setGoalStatus(
  storage: StorageAdapter,
  id: string,
  status: Exclude<GoalStatus, 'achieved'>,
  now: Date,
): Promise<Goal> {
  return storage.transaction(async (tx) => {
    const current = await tx.get('goals', id);
    if (!current) throw new GoalNotFoundError(id);
    if (current.status === 'achieved') return current;
    const next: Goal = { ...current, status, updatedAt: now.toISOString() };
    await tx.put('goals', next);
    return next;
  });
}

export interface GoalResult {
  /** `duplicate`: nothing changed (already achieved / not achieved). */
  outcome: 'achieved' | 'reopened' | 'duplicate';
  goal: Goal;
  xp: XpChange | null;
}

/** Marks a goal as reached and grants its reward — once. */
export async function achieveGoal(
  storage: StorageAdapter,
  id: string,
  now: Date,
): Promise<GoalResult> {
  return storage.transaction(async (tx) => {
    const goal = await tx.get('goals', id);
    if (!goal) throw new GoalNotFoundError(id);
    if (goal.status === 'achieved') return { outcome: 'duplicate', goal, xp: null };

    const key = `goal-achievement:${newId()}`;
    const xp = await awardXp(tx, {
      amount: goal.xpReward,
      sourceKind: 'goal',
      sourceId: goal.id,
      idempotencyKey: key,
      attribute: null,
      classId: null,
      note: goal.title,
      now,
    });
    let currencyTransactionId: string | null = null;
    if (goal.creditReward > 0) {
      const credits = await awardCredits(tx, {
        amount: goal.creditReward,
        sourceKind: 'goal',
        sourceId: goal.id,
        idempotencyKey: key,
        note: goal.title,
        now,
      });
      currencyTransactionId = credits.transaction.id;
    }
    const achieved: Goal = {
      ...goal,
      status: 'achieved',
      achievedAt: now.toISOString(),
      xpTransactionId: xp.transaction.id,
      currencyTransactionId,
      updatedAt: now.toISOString(),
    };
    await tx.put('goals', achieved);
    return { outcome: 'achieved', goal: achieved, xp };
  });
}

/** Reopens an achieved goal and takes its reward back. */
export async function reopenGoal(
  storage: StorageAdapter,
  id: string,
  now: Date,
): Promise<GoalResult> {
  return storage.transaction(async (tx) => {
    const goal = await tx.get('goals', id);
    if (!goal) throw new GoalNotFoundError(id);
    if (goal.status !== 'achieved') return { outcome: 'duplicate', goal, xp: null };

    const xp = goal.xpTransactionId ? await reverseXp(tx, goal.xpTransactionId, now) : null;
    if (goal.currencyTransactionId) await reverseCredits(tx, goal.currencyTransactionId, now);
    const reopened: Goal = {
      ...goal,
      status: 'active',
      achievedAt: null,
      xpTransactionId: null,
      currencyTransactionId: null,
      updatedAt: now.toISOString(),
    };
    await tx.put('goals', reopened);
    return { outcome: 'reopened', goal: reopened, xp };
  });
}

/** Deletes a goal, detaching quests, sub-goals and campaigns. Earned rewards stay. */
export async function deleteGoal(storage: StorageAdapter, id: string, now: Date): Promise<void> {
  await storage.transaction(async (tx) => {
    const iso = now.toISOString();
    await tx.delete('goals', id);
    for (const goal of await tx.getAll('goals')) {
      if (goal.parentId === id) await tx.put('goals', { ...goal, parentId: null, updatedAt: iso });
    }
    for (const quest of await tx.getAll('quests')) {
      if (quest.goalId === id) await tx.put('quests', { ...quest, goalId: null, updatedAt: iso });
    }
    for (const campaign of await tx.getAll('campaigns')) {
      if (campaign.goalId === id) {
        await tx.put('campaigns', { ...campaign, goalId: null, updatedAt: iso });
      }
    }
  });
}
