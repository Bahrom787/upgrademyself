import { describe, expect, it } from 'vitest';
import {
  buildAnalytics,
  type ActivityData,
  type FocusSession,
  type HabitCompletion,
  type QuestCompletion,
  type Skill,
  type XpTransaction,
} from '../src';

const TZ = 'Asia/Tashkent';
let seq = 0;

/** A ledger entry at a local Tashkent time (UTC+5). */
function xp(day: string, amount: number, extra: Partial<XpTransaction> = {}): XpTransaction {
  seq += 1;
  return {
    id: `x${seq}`,
    amount,
    sourceKind: 'quest',
    sourceId: `q${seq}`,
    idempotencyKey: `k${seq}`,
    reversesId: null,
    note: '',
    createdAt: `${day}T07:00:00.000Z`,
    attribute: null,
    classId: null,
    skillIds: [],
    ...extra,
  } as XpTransaction;
}

const done = (day: string, undone = false) =>
  ({
    completedAt: `${day}T07:00:00.000Z`,
    undoneAt: undone ? `${day}T08:00:00.000Z` : null,
  }) as QuestCompletion;
const focus = (day: string, focusedMinutes: number) =>
  ({ endedAt: `${day}T07:00:00.000Z`, focusedMinutes }) as FocusSession;
const habit = (dayKey: string, undone = false) =>
  ({ dayKey, undoneAt: undone ? `${dayKey}T08:00:00.000Z` : null }) as HabitCompletion;

const data = (partial: Partial<ActivityData>): ActivityData => ({
  completions: [],
  focusSessions: [],
  habitCompletions: [],
  readingSessions: [],
  ledger: [],
  timeZone: TZ,
  ...partial,
});

const skill = (id: string, name: string) => ({ id, name }) as Skill;

describe('analytics', () => {
  it('is all zeros for an empty profile, with a bucket per day', () => {
    const result = buildAnalytics(data({}), [], '2026-03-02', '2026-03-08');
    expect(result.days).toBe(7);
    expect(result.bucketSize).toBe('day');
    expect(result.buckets).toHaveLength(7);
    expect(result.totals).toEqual({
      xp: 0,
      quests: 0,
      focusMinutes: 0,
      habitMarks: 0,
      activeDays: 0,
    });
    expect(result.bySource).toEqual([]);
    expect(result.byWeekday.map((row) => row.days)).toEqual([1, 1, 1, 1, 1, 1, 1]);
  });

  it('sums the period and the period before it separately', () => {
    const result = buildAnalytics(
      data({
        ledger: [
          xp('2026-03-02', 100),
          xp('2026-03-08', 50),
          xp('2026-02-28', 30),
          xp('2026-02-20', 999),
        ],
        completions: [done('2026-03-02'), done('2026-03-03', true), done('2026-02-27')],
        focusSessions: [focus('2026-03-04', 25), focus('2026-03-04', 50), focus('2026-03-09', 40)],
        habitCompletions: [habit('2026-03-05'), habit('2026-03-06', true), habit('2026-02-23')],
      }),
      [],
      '2026-03-02',
      '2026-03-08',
    );
    expect(result.totals).toEqual({
      xp: 150,
      quests: 1,
      focusMinutes: 75,
      habitMarks: 1,
      activeDays: 2,
    });
    expect(result.previous).toEqual({
      xp: 30,
      quests: 1,
      focusMinutes: 0,
      habitMarks: 1,
      activeDays: 1,
    });
    expect(result.buckets[0]).toMatchObject({ from: '2026-03-02', xp: 100, quests: 1 });
    expect(result.buckets[2]).toMatchObject({ from: '2026-03-04', focusMinutes: 75 });
    // Bucket sums always equal the totals.
    expect(result.buckets.reduce((sum, bucket) => sum + bucket.xp, 0)).toBe(result.totals.xp);
  });

  it('uses the local day, not the UTC day', () => {
    // 21:30 UTC on 1 March is already 02:30 on 2 March in Tashkent.
    const late = xp('2026-03-01', 40, { createdAt: '2026-03-01T21:30:00.000Z' });
    const result = buildAnalytics(data({ ledger: [late] }), [], '2026-03-02', '2026-03-02');
    expect(result.totals.xp).toBe(40);
  });

  it('counts a reversal against its source on the day it happened', () => {
    const award = xp('2026-03-02', 80, {
      sourceKind: 'habit',
      attribute: 'focus',
      skillIds: ['s1'],
    });
    const reversal = xp('2026-03-03', -80, {
      sourceKind: 'reversal',
      reversesId: award.id,
      attribute: 'focus',
      skillIds: ['s1'],
    });
    const result = buildAnalytics(
      data({ ledger: [award, reversal, xp('2026-03-03', 20)] }),
      [skill('s1', 'Английский')],
      '2026-03-02',
      '2026-03-08',
    );
    expect(result.totals.xp).toBe(20);
    expect(result.buckets[0]!.xp).toBe(80);
    expect(result.buckets[1]!.xp).toBe(-60);
    // The habit nets to zero, so it is not listed at all.
    expect(result.bySource).toEqual([{ source: 'quest', xp: 20 }]);
    expect(result.byAttribute).toEqual([]);
    expect(result.bySkill).toEqual([]);
  });

  it('ranks sources, attributes and skills; shared XP is split between skills', () => {
    const result = buildAnalytics(
      data({
        ledger: [
          xp('2026-03-02', 100, { attribute: 'knowledge', skillIds: ['s1', 's2'] }),
          xp('2026-03-03', 30, { sourceKind: 'focus', attribute: 'focus', skillIds: ['s2'] }),
          xp('2026-03-04', 10, { sourceKind: 'journal', skillIds: ['gone'] }),
        ],
      }),
      [skill('s1', 'Математика'), skill('s2', 'Английский')],
      '2026-03-02',
      '2026-03-08',
    );
    expect(result.bySource).toEqual([
      { source: 'quest', xp: 100 },
      { source: 'focus', xp: 30 },
      { source: 'journal', xp: 10 },
    ]);
    expect(result.byAttribute).toEqual([
      { attribute: 'knowledge', xp: 100 },
      { attribute: 'focus', xp: 30 },
    ]);
    // A deleted skill has no name, so it is not shown.
    expect(result.bySkill).toEqual([
      { skillId: 's2', name: 'Английский', xp: 80 },
      { skillId: 's1', name: 'Математика', xp: 50 },
    ]);
  });

  it('groups long ranges by week, Monday first, clipped to the range', () => {
    // 2026-03-04 is a Wednesday; 90 days end on 2026-06-01, a Monday.
    const result = buildAnalytics(
      data({
        ledger: [
          xp('2026-03-04', 10),
          xp('2026-03-08', 5),
          xp('2026-03-09', 7),
          xp('2026-06-01', 3),
        ],
      }),
      [],
      '2026-03-04',
      '2026-06-01',
    );
    expect(result.days).toBe(90);
    expect(result.bucketSize).toBe('week');
    expect(result.buckets[0]).toMatchObject({ from: '2026-03-04', to: '2026-03-08', xp: 15 });
    expect(result.buckets[1]).toMatchObject({ from: '2026-03-09', to: '2026-03-15', xp: 7 });
    expect(result.buckets.at(-1)).toMatchObject({ from: '2026-06-01', to: '2026-06-01', xp: 3 });
    expect(result.buckets.reduce((sum, bucket) => sum + bucket.xp, 0)).toBe(25);
  });

  it('averages each weekday over how many such days the range has', () => {
    // Two weeks: Mondays are 2 and 9 March.
    const result = buildAnalytics(
      data({ ledger: [xp('2026-03-02', 100), xp('2026-03-09', 50), xp('2026-03-15', 40)] }),
      [],
      '2026-03-02',
      '2026-03-15',
    );
    expect(result.byWeekday[0]).toEqual({ weekday: 1, xp: 150, days: 2, average: 75 });
    expect(result.byWeekday[6]).toEqual({ weekday: 7, xp: 40, days: 2, average: 20 });
    expect(result.byWeekday[2]!.average).toBe(0);
  });

  it('accepts the days in either order', () => {
    const result = buildAnalytics(
      data({ ledger: [xp('2026-03-03', 9)] }),
      [],
      '2026-03-08',
      '2026-03-02',
    );
    expect(result.from).toBe('2026-03-02');
    expect(result.totals.xp).toBe(9);
  });
});
