import { describe, expect, it } from 'vitest';
import {
  buildHabitViews,
  completeHabit,
  createHabit,
  createQuest,
  createSkill,
  deleteHabit,
  deriveLedgerStats,
  deriveSkillXp,
  endRecovery,
  finishFocusSession,
  FOCUS_XP_CAP_MINUTES,
  focusXp,
  getSettings,
  isoWeekday,
  isRecovering,
  OPT_IN_HABITS,
  PLAYER_ID,
  STARTER_HABITS,
  startRecovery,
  undoHabitCompletion,
  updateHabit,
  type HabitInput,
  type StorageAdapter,
} from '../src';
import { freshProfile, ledgerSum, questInput, T0 } from './helpers';

const TZ = 'Asia/Tashkent';
const days = (count: number): Date => new Date(T0.getTime() + count * 86_400_000);
// T0 = 2026-03-10, a Tuesday.

const habitInput = (overrides: Partial<HabitInput> = {}): HabitInput => ({
  title: 'Английский 20 минут',
  notes: '',
  days: [1, 2, 3, 4, 5, 6, 7],
  weeklyTarget: null,
  xpReward: 20,
  skillIds: [],
  goalId: null,
  ...overrides,
});

async function view(storage: StorageAdapter, habitId: string, now: Date) {
  const views = buildHabitViews(
    await storage.getAll('habits'),
    await storage.getAll('habitCompletions'),
    now,
    TZ,
  );
  return views.find((item) => item.habit.id === habitId)!;
}

describe('habits', () => {
  it('knows the weekday in the user time zone', () => {
    expect(isoWeekday(T0, TZ)).toBe(2);
    expect(isoWeekday(new Date('2026-03-08T20:00:00Z'), TZ)).toBe(1); // already Monday in Tashkent
  });

  it('rewards one completion per local day', async () => {
    const storage = await freshProfile();
    const habit = await createHabit(storage, habitInput(), T0);

    expect((await completeHabit(storage, habit.id, T0)).outcome).toBe('completed');
    expect((await completeHabit(storage, habit.id, T0)).outcome).toBe('duplicate');
    expect((await completeHabit(storage, habit.id, days(1))).outcome).toBe('completed');
    expect((await ledgerSum(storage)).xp).toBe(40);
    expect((await storage.getAll('xpTransactions'))[0]).toMatchObject({ sourceKind: 'habit' });
  });

  it('gives half XP for a partial completion', async () => {
    const storage = await freshProfile();
    const habit = await createHabit(storage, habitInput({ xpReward: 25 }), T0);
    const result = await completeHabit(storage, habit.id, T0, true);
    expect(result.completion?.partial).toBe(true);
    expect((await ledgerSum(storage)).xp).toBe(13);
  });

  it('never rewards racing completions twice', async () => {
    const storage = await freshProfile();
    const habit = await createHabit(storage, habitInput(), T0);
    const results = await Promise.all(
      Array.from({ length: 4 }, () => completeHabit(storage, habit.id, T0)),
    );
    expect(results.filter((item) => item.outcome === 'completed')).toHaveLength(1);
    expect((await ledgerSum(storage)).xp).toBe(20);
  });

  it('undo takes the XP back and frees the day', async () => {
    const storage = await freshProfile();
    const habit = await createHabit(storage, habitInput(), T0);
    const done = await completeHabit(storage, habit.id, T0);
    expect((await undoHabitCompletion(storage, done.completion!.id, T0)).outcome).toBe('undone');
    expect((await undoHabitCompletion(storage, done.completion!.id, T0)).outcome).toBe('duplicate');
    expect((await ledgerSum(storage)).xp).toBe(0);
    expect((await completeHabit(storage, habit.id, T0)).outcome).toBe('completed');
  });

  it('trains linked skills and the organization attribute', async () => {
    const storage = await freshProfile();
    const skill = await createSkill(
      storage,
      {
        name: 'English',
        description: '',
        category: 'education',
        parentId: null,
        prerequisiteIds: [],
        classId: null,
        position: { x: 0, y: 0 },
      },
      T0,
    );
    const habit = await createHabit(storage, habitInput({ skillIds: [skill.id, 'ghost'] }), T0);
    await completeHabit(storage, habit.id, T0);
    const ledger = await storage.getAll('xpTransactions');
    expect(deriveSkillXp(ledger)).toEqual({ [skill.id]: 20 });
    expect(deriveLedgerStats(ledger).byAttribute).toEqual({ organization: 20 });
  });

  it('follows fixed weekdays', async () => {
    const storage = await freshProfile();
    const karate = await createHabit(
      storage,
      habitInput({ title: 'Каратэ', days: [5, 1, 3, 3] }),
      T0,
    );
    expect(karate.days).toEqual([1, 3, 5]);
    expect((await view(storage, karate.id, T0)).dueToday).toBe(false); // Tuesday
    expect((await view(storage, karate.id, days(1))).dueToday).toBe(true); // Wednesday
    expect((await view(storage, karate.id, T0)).weeklyGoal).toBe(3);
  });

  it('supports a flexible "N times a week" schedule', async () => {
    const storage = await freshProfile();
    const reading = await createHabit(storage, habitInput({ weeklyTarget: 2 }), T0);
    expect((await view(storage, reading.id, T0)).dueToday).toBe(true);
    await completeHabit(storage, reading.id, T0);
    await completeHabit(storage, reading.id, days(1));
    const thursday = await view(storage, reading.id, days(2));
    expect(thursday).toMatchObject({ doneThisWeek: 2, weeklyGoal: 2, dueToday: false });
    // A new week starts fresh.
    expect((await view(storage, reading.id, days(6))).dueToday).toBe(true);
  });

  it('missed days cost nothing and never reset the history', async () => {
    const storage = await freshProfile();
    const habit = await createHabit(storage, habitInput(), T0);
    await completeHabit(storage, habit.id, T0);
    const before = await storage.get('characters', PLAYER_ID);

    const later = await view(storage, habit.id, days(20));
    expect(later.total).toBe(1);
    expect(later.recent.size).toBe(1);
    expect(later.today).toBeUndefined();
    expect(await storage.get('characters', PLAYER_ID)).toEqual(before);
  });

  it('paused habits are not due; deleting keeps earned XP', async () => {
    const storage = await freshProfile();
    const habit = await createHabit(storage, habitInput(), T0);
    await completeHabit(storage, habit.id, T0);
    await updateHabit(storage, habit.id, { status: 'paused' }, T0);
    expect((await view(storage, habit.id, days(1))).dueToday).toBe(false);

    await deleteHabit(storage, habit.id);
    expect(await storage.getAll('habitCompletions')).toHaveLength(0);
    expect((await ledgerSum(storage)).xp).toBe(20);
  });

  it('validates input and keeps opt-in habits out of the defaults', async () => {
    const storage = await freshProfile();
    await expect(createHabit(storage, habitInput({ days: [] }), T0)).rejects.toThrow();
    await expect(createHabit(storage, habitInput({ days: [8] }), T0)).rejects.toThrow();
    await expect(createHabit(storage, habitInput({ xpReward: 9999 }), T0)).rejects.toThrow();
    expect(STARTER_HABITS).toHaveLength(9);
    expect(OPT_IN_HABITS).toEqual(['prayer']);
  });
});

describe('focus sessions', () => {
  it('pays per focused minute, with a floor and a cap', () => {
    expect(focusXp(4)).toBe(0);
    expect(focusXp(5)).toBe(5);
    expect(focusXp(25)).toBe(25);
    expect(focusXp(FOCUS_XP_CAP_MINUTES)).toBe(50);
    // Three hours without a break is worth no more than fifty minutes.
    expect(focusXp(180)).toBe(50);
    expect(focusXp(Number.NaN)).toBe(0);
  });

  it('records a session once and sends XP to the task skills', async () => {
    const storage = await freshProfile();
    const skill = await createSkill(
      storage,
      {
        name: 'SAT Math',
        description: '',
        category: 'education',
        parentId: null,
        prerequisiteIds: [],
        classId: null,
        position: { x: 0, y: 0 },
      },
      T0,
    );
    const quest = await createQuest(storage, questInput({ skillIds: [skill.id] }), T0);
    const input = {
      runId: 'run-1',
      questId: quest.id,
      plannedMinutes: 25,
      focusedMinutes: 25,
      startedAt: T0,
    };

    const first = await finishFocusSession(storage, input, days(0));
    expect(first).toMatchObject({ outcome: 'recorded', session: { label: quest.title } });
    expect((await finishFocusSession(storage, input, days(0))).outcome).toBe('duplicate');

    const ledger = await storage.getAll('xpTransactions');
    expect(ledger).toHaveLength(1);
    expect(ledger[0]).toMatchObject({ amount: 25, sourceKind: 'focus', attribute: 'focus' });
    expect(deriveSkillXp(ledger)).toEqual({ [skill.id]: 25 });
    // Focusing on a quest does not complete it.
    expect((await storage.get('quests', quest.id))?.status).toBe('available');
  });

  it('keeps short sessions in the history without XP', async () => {
    const storage = await freshProfile();
    const result = await finishFocusSession(
      storage,
      { runId: 'short', questId: null, plannedMinutes: 25, focusedMinutes: 3, startedAt: T0 },
      T0,
    );
    expect(result.session).toMatchObject({ focusedMinutes: 3, xpTransactionId: null, label: '' });
    expect(await storage.getAll('xpTransactions')).toHaveLength(0);
  });
});

describe('focus: a timer left running', () => {
  it('never records more minutes than were planned', async () => {
    const storage = await freshProfile();
    const result = await finishFocusSession(
      storage,
      { runId: 'left-open', questId: null, plannedMinutes: 25, focusedMinutes: 240, startedAt: T0 },
      new Date(T0.getTime() + 240 * 60_000),
    );
    expect(result.session.focusedMinutes).toBe(25);
    expect(result.xp?.transaction.amount).toBe(25);
  });
});

describe('recovery mode', () => {
  it('is off by default and ends by itself at the return date', async () => {
    const storage = await freshProfile();
    expect(isRecovering(await getSettings(storage), T0)).toBe(false);

    const { settings } = await startRecovery(
      storage,
      { until: days(3), note: 'Простуда', shiftDeadlines: false },
      T0,
    );
    expect(isRecovering(settings, days(1))).toBe(true);
    expect(isRecovering(settings, days(4))).toBe(false);
    expect(settings.recovery.note).toBe('Простуда');
  });

  it('changes nothing about progress', async () => {
    const storage = await freshProfile();
    const habit = await createHabit(storage, habitInput(), T0);
    await completeHabit(storage, habit.id, T0);
    const before = await storage.get('characters', PLAYER_ID);
    const ledgerBefore = await storage.getAll('xpTransactions');

    await startRecovery(storage, { until: null, note: '', shiftDeadlines: false }, T0);
    expect(isRecovering(await getSettings(storage), days(30))).toBe(true);
    await endRecovery(storage, days(30));

    expect(isRecovering(await getSettings(storage), days(30))).toBe(false);
    expect(await storage.get('characters', PLAYER_ID)).toEqual(before);
    expect(await storage.getAll('xpTransactions')).toEqual(ledgerBefore);
    expect(await storage.getAll('habitCompletions')).toHaveLength(1);
  });

  it('can move deadlines inside the rest to the return date — and only those', async () => {
    const storage = await freshProfile();
    const inside = await createQuest(
      storage,
      questInput({ title: 'Внутри', deadline: days(1).toISOString() }),
      T0,
    );
    const after = await createQuest(
      storage,
      questInput({ title: 'После', deadline: days(9).toISOString() }),
      T0,
    );
    const past = await createQuest(
      storage,
      questInput({ title: 'Раньше', deadline: days(-2).toISOString() }),
      T0,
    );

    const { shifted } = await startRecovery(
      storage,
      { until: days(3), note: '', shiftDeadlines: true },
      T0,
    );
    expect(shifted).toBe(1);
    expect((await storage.get('quests', inside.id))?.deadline).toBe(days(3).toISOString());
    expect((await storage.get('quests', after.id))?.deadline).toBe(days(9).toISOString());
    expect((await storage.get('quests', past.id))?.deadline).toBe(days(-2).toISOString());
  });

  it('rejects a return date in the past', async () => {
    const storage = await freshProfile();
    await expect(
      startRecovery(storage, { until: days(-1), note: '', shiftDeadlines: false }, T0),
    ).rejects.toThrow(RangeError);
  });
});
