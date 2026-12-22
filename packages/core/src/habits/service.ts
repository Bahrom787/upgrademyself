/**
 * Habit Engine. A habit can be done once per local day, fully or partly. Missed days
 * cost nothing: there are no streaks to lose and nothing is ever reset.
 */
import {
  habitInputSchema,
  habitSchema,
  type Habit,
  type HabitCompletion,
  type HabitInput,
  type HabitStatus,
} from '../model';
import type { StorageAdapter } from '../ports';
import { awardXp, reverseXp, type XpChange } from '../progression/ledger';
import { getSettings } from '../settings';
import { dayKey, localDate, newId, weekKey } from '../time';

export class HabitNotFoundError extends Error {
  constructor(id: string) {
    super(`Habit ${id} not found`);
    this.name = 'HabitNotFoundError';
  }
}

/** ISO weekday (1 = Monday … 7 = Sunday) of `date` in `timeZone`. */
export function isoWeekday(date: Date, timeZone: string): number {
  const { year, month, day } = localDate(date, timeZone);
  return new Date(Date.UTC(year, month - 1, day)).getUTCDay() || 7;
}

export async function createHabit(
  storage: StorageAdapter,
  input: HabitInput,
  now: Date,
): Promise<Habit> {
  const iso = now.toISOString();
  const clean = habitInputSchema.parse(input);
  const habit: Habit = habitSchema.parse({
    ...clean,
    days: [...new Set(clean.days)].sort(),
    id: newId(),
    status: 'active',
    createdAt: iso,
    updatedAt: iso,
  });
  await storage.put('habits', habit);
  return habit;
}

export async function updateHabit(
  storage: StorageAdapter,
  id: string,
  patch: Partial<HabitInput> & { status?: HabitStatus },
  now: Date,
): Promise<Habit> {
  return storage.transaction(async (tx) => {
    const current = await tx.get('habits', id);
    if (!current) throw new HabitNotFoundError(id);
    const { status, ...fields } = patch;
    const next: Habit = habitSchema.parse({
      ...current,
      ...habitInputSchema.partial().parse(fields),
      status: status ?? current.status,
      updatedAt: now.toISOString(),
    });
    next.days = [...new Set(next.days)].sort();
    await tx.put('habits', next);
    return next;
  });
}

/** Deletes a habit and its completion records. Earned XP stays in the ledger. */
export async function deleteHabit(storage: StorageAdapter, id: string): Promise<void> {
  await storage.transaction(async (tx) => {
    for (const completion of await tx.findBy('habitCompletions', 'habitId', id)) {
      await tx.delete('habitCompletions', completion.id);
    }
    await tx.delete('habits', id);
  });
}

export interface HabitResult {
  /** `duplicate`: already done today (or not done, when undoing). */
  outcome: 'completed' | 'undone' | 'duplicate';
  completion: HabitCompletion | null;
  xp: XpChange | null;
}

/** Marks a habit done for today. A partial completion earns half the XP. */
export async function completeHabit(
  storage: StorageAdapter,
  habitId: string,
  now: Date,
  partial = false,
): Promise<HabitResult> {
  return storage.transaction(async (tx) => {
    const habit = await tx.get('habits', habitId);
    if (!habit) throw new HabitNotFoundError(habitId);
    const { timeZone } = await getSettings(tx, now);
    const day = dayKey(now, timeZone);
    const activeKey = `${habit.id}:${day}`;

    const [existing] = await tx.findBy('habitCompletions', 'activeKey', activeKey);
    if (existing) return { outcome: 'duplicate', completion: existing, xp: null };

    const id = newId();
    const skillIds = (await Promise.all(habit.skillIds.map((item) => tx.get('skills', item))))
      .filter((skill) => skill !== undefined)
      .map((skill) => skill.id);
    const xp = await awardXp(tx, {
      amount: partial ? Math.round(habit.xpReward / 2) : habit.xpReward,
      sourceKind: 'habit',
      sourceId: habit.id,
      idempotencyKey: `habit-completion:${id}`,
      attribute: 'organization',
      classId: null,
      skillIds,
      note: habit.title,
      now,
    });
    const completion: HabitCompletion = {
      id,
      habitId: habit.id,
      dayKey: day,
      activeKey,
      partial,
      xpTransactionId: xp.transaction.id,
      completedAt: now.toISOString(),
      undoneAt: null,
    };
    await tx.put('habitCompletions', completion);
    return { outcome: 'completed', completion, xp };
  });
}

export async function undoHabitCompletion(
  storage: StorageAdapter,
  completionId: string,
  now: Date,
): Promise<HabitResult> {
  return storage.transaction(async (tx) => {
    const completion = await tx.get('habitCompletions', completionId);
    if (!completion) throw new Error(`Habit completion ${completionId} not found`);
    if (completion.undoneAt) return { outcome: 'duplicate', completion, xp: null };
    const xp = await reverseXp(tx, completion.xpTransactionId, now);
    const undone: HabitCompletion = {
      ...completion,
      activeKey: `undone:${completion.id}`,
      undoneAt: now.toISOString(),
    };
    await tx.put('habitCompletions', undone);
    return { outcome: 'undone', completion: undone, xp };
  });
}

export interface HabitView {
  habit: Habit;
  /** Today's completion, if any. */
  today: HabitCompletion | undefined;
  /** Planned for today (always false while paused or archived). */
  dueToday: boolean;
  doneThisWeek: number;
  /** Planned completions per week. */
  weeklyGoal: number;
  /** Day keys of the last 35 days with a completion: `true` = full, `false` = partial. */
  recent: Map<string, boolean>;
  total: number;
}

/** Everything a screen needs about habits, derived from completions. Nothing is stored. */
export function buildHabitViews(
  habits: readonly Habit[],
  completions: readonly HabitCompletion[],
  now: Date,
  timeZone: string,
): HabitView[] {
  const today = dayKey(now, timeZone);
  const week = weekKey(now, timeZone);
  const weekday = isoWeekday(now, timeZone);
  const earliest = dayKey(new Date(now.getTime() - 34 * 86_400_000), timeZone);

  return habits.map((habit) => {
    const own = completions.filter((item) => item.habitId === habit.id && !item.undoneAt);
    const doneThisWeek = own.filter(
      (item) => weekKey(new Date(item.completedAt), timeZone) === week,
    ).length;
    const weeklyGoal = habit.weeklyTarget ?? habit.days.length;
    const todays = own.find((item) => item.dayKey === today);
    const planned = habit.weeklyTarget
      ? doneThisWeek < habit.weeklyTarget || todays !== undefined
      : habit.days.includes(weekday);
    return {
      habit,
      today: todays,
      dueToday: habit.status === 'active' && planned,
      doneThisWeek,
      weeklyGoal,
      recent: new Map(
        own.filter((item) => item.dayKey >= earliest).map((item) => [item.dayKey, !item.partial]),
      ),
      total: own.length,
    };
  });
}

/** Example habits from the specification. Added only when the user picks them. */
export const STARTER_HABITS = [
  'reading',
  'english',
  'review',
  'projects',
  'sat',
  'planning',
  'prayer',
  'rest',
  'sleep',
] as const;
export type StarterHabitId = (typeof STARTER_HABITS)[number];

/** Habits that are personal choices and must never be pre-selected. */
export const OPT_IN_HABITS: readonly StarterHabitId[] = ['prayer'];
