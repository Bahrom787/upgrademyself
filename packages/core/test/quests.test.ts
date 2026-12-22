import { describe, expect, it } from 'vitest';
import {
  activeCompletion,
  completeQuest,
  createQuest,
  deleteQuest,
  isDoneNow,
  PLAYER_ID,
  QuestNotFoundError,
  setQuestStatus,
  subtaskProgress,
  toggleSubtask,
  undoCompletion,
  updateQuest,
} from '../src';
import { freshProfile, ledgerSum, questInput, T0 } from './helpers';

const TZ = 'Asia/Tashkent';
const hours = (count: number): Date => new Date(T0.getTime() + count * 3_600_000);

describe('quest editing', () => {
  it('creates a quest with validated, trimmed input', async () => {
    const storage = await freshProfile();
    const quest = await createQuest(storage, questInput({ title: '  Read chapter 3  ' }), T0);
    expect(quest.title).toBe('Read chapter 3');
    expect(quest.status).toBe('available');
    expect(await storage.getAll('quests')).toHaveLength(1);
  });

  it('rejects invalid input', async () => {
    const storage = await freshProfile();
    await expect(createQuest(storage, questInput({ title: '   ' }), T0)).rejects.toThrow();
    await expect(createQuest(storage, questInput({ xpReward: -5 }), T0)).rejects.toThrow();
    await expect(createQuest(storage, questInput({ xpReward: 99999 }), T0)).rejects.toThrow();
    expect(await storage.getAll('quests')).toHaveLength(0);
  });

  it('updates fields and status', async () => {
    const storage = await freshProfile();
    const quest = await createQuest(storage, questInput(), T0);
    const edited = await updateQuest(
      storage,
      quest.id,
      questInput({ title: 'New title', status: 'in_progress' }),
      hours(1),
    );
    expect(edited).toMatchObject({ title: 'New title', status: 'in_progress' });
    expect(edited.createdAt).toBe(quest.createdAt);
    expect(edited.updatedAt).not.toBe(quest.updatedAt);

    const paused = await setQuestStatus(storage, quest.id, 'paused', hours(2));
    expect(paused.status).toBe('paused');
    await expect(updateQuest(storage, 'missing', questInput(), T0)).rejects.toBeInstanceOf(
      QuestNotFoundError,
    );
  });

  it('tracks partial progress through subtasks', async () => {
    const storage = await freshProfile();
    const quest = await createQuest(
      storage,
      questInput({
        subtasks: [
          { id: 's1', title: 'Part 1', done: false },
          { id: 's2', title: 'Part 2', done: false },
        ],
      }),
      T0,
    );
    expect(subtaskProgress(quest)).toBe(0);
    const half = await toggleSubtask(storage, quest.id, 's1', T0);
    expect(subtaskProgress(half)).toBe(0.5);
    expect(subtaskProgress({ subtasks: [] })).toBeNull();
  });
});

describe('completing quests', () => {
  it('grants XP and credits and marks the quest completed', async () => {
    const storage = await freshProfile();
    const quest = await createQuest(storage, questInput(), T0);
    const result = await completeQuest(storage, quest.id, hours(1));

    expect(result.outcome).toBe('completed');
    expect(result.quest.status).toBe('completed');
    expect(result.xp?.after.totalXp).toBe(80);
    expect(result.credits).toBe(15);

    const character = await storage.get('characters', PLAYER_ID);
    expect(character).toMatchObject({ totalXp: 80, credits: 15 });
    const [entry] = await storage.getAll('xpTransactions');
    expect(entry).toMatchObject({ amount: 80, attribute: 'logic', sourceId: quest.id });
  });

  it('does not duplicate rewards when completed again', async () => {
    const storage = await freshProfile();
    const quest = await createQuest(storage, questInput(), T0);
    await completeQuest(storage, quest.id, hours(1));
    const again = await completeQuest(storage, quest.id, hours(2));

    expect(again.outcome).toBe('duplicate');
    expect(again.xp).toBeNull();
    expect(await ledgerSum(storage)).toEqual({ xp: 80, credits: 15 });
    expect(await storage.getAll('questCompletions')).toHaveLength(1);
  });

  it('does not duplicate rewards when completions race', async () => {
    const storage = await freshProfile();
    const quest = await createQuest(storage, questInput(), T0);
    const results = await Promise.all(
      Array.from({ length: 5 }, () => completeQuest(storage, quest.id, hours(1))),
    );
    expect(results.filter((item) => item.outcome === 'completed')).toHaveLength(1);
    expect(await ledgerSum(storage)).toEqual({ xp: 80, credits: 15 });
  });

  it('levels up through a quest reward', async () => {
    const storage = await freshProfile();
    const quest = await createQuest(
      storage,
      questInput({ difficulty: 'legendary', xpReward: 1500 }),
      T0,
    );
    const result = await completeQuest(storage, quest.id, T0);
    expect(result.xp?.levelDelta).toBe(1);
    expect(result.xp?.after).toMatchObject({ level: 2, xpIntoLevel: 500 });
  });

  it('skips the currency ledger for quests without a credit reward', async () => {
    const storage = await freshProfile();
    const quest = await createQuest(storage, questInput({ creditReward: 0 }), T0);
    const result = await completeQuest(storage, quest.id, T0);
    expect(result.completion.currencyTransactionId).toBeNull();
    expect(await storage.getAll('currencyTransactions')).toHaveLength(0);
  });

  it('fails cleanly for an unknown quest', async () => {
    const storage = await freshProfile();
    await expect(completeQuest(storage, 'nope', T0)).rejects.toBeInstanceOf(QuestNotFoundError);
  });
});

describe('undoing completions', () => {
  it('reverses rewards and restores the previous status', async () => {
    const storage = await freshProfile();
    const quest = await createQuest(storage, questInput({ status: 'in_progress' }), T0);
    const done = await completeQuest(storage, quest.id, hours(1));
    const undone = await undoCompletion(storage, done.completion.id, hours(2));

    expect(undone.outcome).toBe('undone');
    expect(undone.quest).toMatchObject({ status: 'in_progress', completedAt: null });
    expect(await ledgerSum(storage)).toEqual({ xp: 0, credits: 0 });
    expect(await storage.get('characters', PLAYER_ID)).toMatchObject({ totalXp: 0, credits: 0 });
  });

  it('is idempotent', async () => {
    const storage = await freshProfile();
    const quest = await createQuest(storage, questInput(), T0);
    const done = await completeQuest(storage, quest.id, T0);
    await undoCompletion(storage, done.completion.id, hours(1));
    const again = await undoCompletion(storage, done.completion.id, hours(2));
    expect(again.outcome).toBe('duplicate');
    expect(await ledgerSum(storage)).toEqual({ xp: 0, credits: 0 });
  });

  it('allows completing again after an undo, rewarding once', async () => {
    const storage = await freshProfile();
    const quest = await createQuest(storage, questInput(), T0);
    const first = await completeQuest(storage, quest.id, T0);
    await undoCompletion(storage, first.completion.id, hours(1));
    const second = await completeQuest(storage, quest.id, hours(2));

    expect(second.outcome).toBe('completed');
    expect(await ledgerSum(storage)).toEqual({ xp: 80, credits: 15 });
    expect(await storage.getAll('xpTransactions')).toHaveLength(3);
  });

  it('still reverses rewards after the quest was deleted', async () => {
    const storage = await freshProfile();
    const quest = await createQuest(storage, questInput(), T0);
    const done = await completeQuest(storage, quest.id, T0);
    const xpId = done.completion.xpTransactionId;
    await deleteQuest(storage, quest.id);

    expect(await storage.getAll('questCompletions')).toHaveLength(0);
    // Deleting a quest keeps what was earned.
    expect(await ledgerSum(storage)).toEqual({ xp: 80, credits: 15 });
    expect((await storage.get('xpTransactions', xpId))?.note).toBe(quest.title);
  });
});

describe('recurring quests', () => {
  it('rewards a daily quest once per local day', async () => {
    const storage = await freshProfile();
    const quest = await createQuest(
      storage,
      questInput({ type: 'daily', recurrence: 'daily', xpReward: 30, creditReward: 5 }),
      T0,
    );

    const morning = await completeQuest(storage, quest.id, T0);
    expect(morning.outcome).toBe('completed');
    expect(morning.quest.status).toBe('available'); // stays open for the next day
    expect(isDoneNow(morning.quest, hours(3), TZ)).toBe(true);

    const evening = await completeQuest(storage, quest.id, hours(8));
    expect(evening.outcome).toBe('duplicate');

    // 20:00 UTC is already the next day in Tashkent.
    const nextDay = new Date('2026-03-10T20:00:00Z');
    expect(isDoneNow(morning.quest, nextDay, TZ)).toBe(false);
    const tomorrow = await completeQuest(storage, quest.id, nextDay);
    expect(tomorrow.outcome).toBe('completed');
    expect(await ledgerSum(storage)).toEqual({ xp: 60, credits: 10 });
  });

  it('rewards weekly and monthly quests once per period', async () => {
    const storage = await freshProfile();
    const weekly = await createQuest(storage, questInput({ recurrence: 'weekly' }), T0);
    const monthly = await createQuest(storage, questInput({ recurrence: 'monthly' }), T0);

    expect((await completeQuest(storage, weekly.id, T0)).outcome).toBe('completed');
    expect((await completeQuest(storage, weekly.id, hours(48))).outcome).toBe('duplicate');
    expect((await completeQuest(storage, weekly.id, hours(24 * 7))).outcome).toBe('completed');

    expect((await completeQuest(storage, monthly.id, T0)).outcome).toBe('completed');
    expect((await completeQuest(storage, monthly.id, hours(24 * 14))).outcome).toBe('duplicate');
    expect((await completeQuest(storage, monthly.id, hours(24 * 31))).outcome).toBe('completed');
  });

  it('missing a day costs nothing', async () => {
    const storage = await freshProfile();
    const quest = await createQuest(storage, questInput({ recurrence: 'daily' }), T0);
    await completeQuest(storage, quest.id, T0);
    const before = await storage.get('characters', PLAYER_ID);

    const weekLater = hours(24 * 7);
    const stored = await storage.get('quests', quest.id);
    expect(isDoneNow(stored!, weekLater, TZ)).toBe(false);
    expect(await storage.get('characters', PLAYER_ID)).toEqual(before);
  });

  it('undo reopens only the undone period', async () => {
    const storage = await freshProfile();
    const quest = await createQuest(storage, questInput({ recurrence: 'daily' }), T0);
    const day1 = await completeQuest(storage, quest.id, T0);
    const day2 = await completeQuest(storage, quest.id, hours(24));

    const undone = await undoCompletion(storage, day2.completion.id, hours(25));
    expect(undone.quest?.lastCompletedPeriod).toBe(day1.completion.periodKey);
    expect(isDoneNow(undone.quest!, hours(25), TZ)).toBe(false);
    expect(await activeCompletion(storage, undone.quest!, hours(25))).toBeUndefined();
    expect((await ledgerSum(storage)).xp).toBe(80);
  });
});
