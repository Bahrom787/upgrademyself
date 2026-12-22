/**
 * Challenges: a goal for a stretch of days, counted from what was really done in that
 * time. Reaching it pays a reward once. Not reaching it costs nothing — the challenge
 * simply ends and can be started again.
 */
import {
  challengeInputSchema,
  challengeSchema,
  type Challenge,
  type ChallengeInput,
  type ChallengeMetric,
  type FocusSession,
  type HabitCompletion,
  type QuestCompletion,
  type ReadingSession,
  type XpTransaction,
} from '../model';
import type { StorageAdapter } from '../ports';
import { awardXp, type XpChange } from '../progression/ledger';
import { addDays, dayKey, newId } from '../time';
import { addNotification } from './notifications';

export interface ChallengeData {
  completions: readonly QuestCompletion[];
  focusSessions: readonly FocusSession[];
  habitCompletions: readonly HabitCompletion[];
  readingSessions: readonly ReadingSession[];
  ledger: readonly XpTransaction[];
  timeZone: string;
}

export type ChallengeState = 'active' | 'reached' | 'completed' | 'ended' | 'upcoming';

export interface ChallengeView {
  challenge: Challenge;
  progress: number;
  fraction: number;
  state: ChallengeState;
  daysLeft: number;
}

/** How much of the challenge's metric was done between its first and last day. */
export function challengeProgress(challenge: Challenge, data: ChallengeData): number {
  const within = (day: string): boolean => day >= challenge.startDay && day <= challenge.endDay;
  const local = (iso: string): string => dayKey(new Date(iso), data.timeZone);
  switch (challenge.metric) {
    case 'quests':
      return data.completions.filter(
        (item) => item.undoneAt === null && within(local(item.completedAt)),
      ).length;
    case 'focusMinutes':
      return data.focusSessions
        .filter((item) => within(local(item.endedAt)))
        .reduce((sum, item) => sum + item.focusedMinutes, 0);
    case 'habitMarks':
      return data.habitCompletions.filter((item) => item.undoneAt === null && within(item.dayKey))
        .length;
    case 'readingUnits':
      return data.readingSessions
        .filter((item) => within(item.dayKey))
        .reduce((sum, item) => sum + item.units, 0);
    case 'xp':
      // The challenge's own reward does not count toward itself.
      return Math.max(
        0,
        data.ledger
          .filter((entry) => within(local(entry.createdAt)) && entry.sourceId !== challenge.id)
          .reduce((sum, entry) => sum + entry.amount, 0),
      );
  }
}

export function buildChallengeViews(
  challenges: readonly Challenge[],
  data: ChallengeData,
  today: string,
): ChallengeView[] {
  return challenges.map((challenge) => {
    const progress = challengeProgress(challenge, data);
    const state: ChallengeState = challenge.completedAt
      ? 'completed'
      : progress >= challenge.target
        ? 'reached'
        : today > challenge.endDay
          ? 'ended'
          : today < challenge.startDay
            ? 'upcoming'
            : 'active';
    return {
      challenge,
      progress,
      fraction: Math.min(1, progress / challenge.target),
      state,
      daysLeft: Math.max(
        0,
        Math.round((Date.parse(challenge.endDay) - Date.parse(today)) / 86_400_000) + 1,
      ),
    };
  });
}

export async function createChallenge(
  storage: StorageAdapter,
  input: ChallengeInput,
  now: Date,
): Promise<Challenge> {
  const clean = challengeInputSchema.parse(input);
  if (clean.endDay < clean.startDay)
    throw new RangeError('A challenge cannot end before it starts');
  const challenge = challengeSchema.parse({
    ...clean,
    id: newId(),
    completedAt: null,
    xpTransactionId: null,
    createdAt: now.toISOString(),
  });
  await storage.put('challenges', challenge);
  return challenge;
}

/** Deletes a challenge. A reward that was already claimed stays. */
export async function deleteChallenge(storage: StorageAdapter, id: string): Promise<void> {
  await storage.delete('challenges', id);
}

export class ChallengeNotReachedError extends Error {
  constructor() {
    super('The challenge target has not been reached');
    this.name = 'ChallengeNotReachedError';
  }
}

/** Pays the reward of a challenge whose target was reached. Works once. */
export async function claimChallenge(
  storage: StorageAdapter,
  id: string,
  data: ChallengeData,
  now: Date,
): Promise<{ challenge: Challenge; xp: XpChange | null }> {
  return storage.transaction(async (tx) => {
    const challenge = await tx.get('challenges', id);
    if (!challenge) throw new Error(`Challenge ${id} not found`);
    if (challenge.completedAt) return { challenge, xp: null };
    if (challengeProgress(challenge, data) < challenge.target) throw new ChallengeNotReachedError();
    const xp =
      challenge.xpReward > 0
        ? await awardXp(tx, {
            amount: challenge.xpReward,
            sourceKind: 'challenge',
            sourceId: challenge.id,
            idempotencyKey: `challenge:${challenge.id}`,
            attribute: 'focus',
            classId: null,
            skillIds: [],
            note: challenge.title,
            now,
          })
        : null;
    const next: Challenge = {
      ...challenge,
      completedAt: now.toISOString(),
      xpTransactionId: xp?.transaction.id ?? null,
    };
    await tx.put('challenges', next);
    await addNotification(
      tx,
      { kind: 'challenge', title: challenge.title, link: '/challenges' },
      now,
    );
    return { challenge: next, xp };
  });
}

/** Ready-made challenges. Rewards are fixed here, in proportion to the effort. */
export const CHALLENGE_TEMPLATES: readonly {
  key: string;
  metric: ChallengeMetric;
  target: number;
  days: number;
  xpReward: number;
}[] = [
  { key: 'quests-5', metric: 'quests', target: 5, days: 7, xpReward: 100 },
  { key: 'focus-120', metric: 'focusMinutes', target: 120, days: 7, xpReward: 100 },
  { key: 'habits-10', metric: 'habitMarks', target: 10, days: 7, xpReward: 80 },
  { key: 'reading-100', metric: 'readingUnits', target: 100, days: 14, xpReward: 150 },
  { key: 'xp-1000', metric: 'xp', target: 1000, days: 14, xpReward: 150 },
];

export function challengeFromTemplate(
  key: string,
  title: string,
  today: string,
): ChallengeInput | null {
  const template = CHALLENGE_TEMPLATES.find((item) => item.key === key);
  if (!template) return null;
  return {
    title,
    metric: template.metric,
    target: template.target,
    startDay: today,
    endDay: addDays(today, template.days - 1),
    xpReward: template.xpReward,
  };
}
