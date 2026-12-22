import type { Difficulty, Priority, Quest } from '@system/core';

export const DIFFICULTY_TONES: Record<
  Difficulty,
  'success' | 'primary' | 'accent' | 'warn' | 'danger'
> = {
  easy: 'success',
  normal: 'primary',
  hard: 'accent',
  expert: 'warn',
  legendary: 'danger',
};

const PRIORITY_WEIGHT: Record<Priority, number> = { critical: 0, high: 1, medium: 2, low: 3 };

/** Order for working lists: open before done, then priority, nearest deadline, newest. */
export function compareQuests(doneIds: ReadonlySet<string>) {
  return (a: Quest, b: Quest): number => {
    const done = Number(doneIds.has(a.id)) - Number(doneIds.has(b.id));
    if (done !== 0) return done;
    const priority = PRIORITY_WEIGHT[a.priority] - PRIORITY_WEIGHT[b.priority];
    if (priority !== 0) return priority;
    if (a.deadline !== b.deadline) {
      if (!a.deadline) return 1;
      if (!b.deadline) return -1;
      return a.deadline.localeCompare(b.deadline);
    }
    return b.createdAt.localeCompare(a.createdAt);
  };
}

export function isOverdue(quest: Quest, now: Date): boolean {
  return quest.deadline !== null && quest.status !== 'completed' && new Date(quest.deadline) < now;
}
