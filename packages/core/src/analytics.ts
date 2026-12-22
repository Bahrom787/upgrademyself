/**
 * Analytics: plain sums over what has been recorded. Nothing here is stored and nothing
 * rates the person — the numbers describe activity (XP, quests, minutes), not ability.
 */
import type { Skill } from './model';
import type { ChallengeData } from './rpg/challenges';
import { addDays, dayKey, daysBetween, startOfWeek, weekdayOf } from './time';

/** The records analytics reads. Same shape the challenges use. */
export type ActivityData = ChallengeData;

export interface AnalyticsTotals {
  xp: number;
  quests: number;
  focusMinutes: number;
  habitMarks: number;
  /** Days with at least one XP award. */
  activeDays: number;
}

export interface AnalyticsBucket extends Omit<AnalyticsTotals, 'activeDays'> {
  /** First and last local day of the bucket, inclusive. */
  from: string;
  to: string;
}

export interface Analytics {
  from: string;
  to: string;
  days: number;
  /** Days up to a month are shown one by one; longer ranges are grouped by week. */
  bucketSize: 'day' | 'week';
  totals: AnalyticsTotals;
  /** The same number of days immediately before `from`. */
  previous: AnalyticsTotals;
  buckets: AnalyticsBucket[];
  /** Net XP by where it came from, largest first; sources with nothing are left out. */
  bySource: { source: string; xp: number }[];
  byAttribute: { attribute: string; xp: number }[];
  bySkill: { skillId: string; name: string; xp: number }[];
  /** Monday first. `average` is XP per such weekday in the range. */
  byWeekday: { weekday: number; xp: number; days: number; average: number }[];
}

const emptyTotals = (): AnalyticsTotals => ({
  xp: 0,
  quests: 0,
  focusMinutes: 0,
  habitMarks: 0,
  activeDays: 0,
});

function ranked<K extends string>(totals: Map<string, number>, key: K) {
  return [...totals]
    .filter(([, xp]) => xp > 0)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([id, xp]) => ({ [key]: id, xp: Math.round(xp) }) as Record<K, string> & { xp: number });
}

/**
 * Everything the analytics screen shows for the local days `from`…`to`, inclusive.
 * A reversal counts on the day it happened, against the source it reverses.
 */
export function buildAnalytics(
  data: ActivityData,
  skills: readonly Skill[],
  from: string,
  to: string,
): Analytics {
  if (to < from) [from, to] = [to, from];
  const days = daysBetween(from, to) + 1;
  const bucketSize = days <= 31 ? 'day' : 'week';
  const previousFrom = addDays(from, -days);
  const local = (iso: string): string => dayKey(new Date(iso), data.timeZone);

  const buckets: AnalyticsBucket[] = [];
  const bucketOf = new Map<string, AnalyticsBucket>();
  for (let day = from; day <= to; day = addDays(day, 1)) {
    let bucket = buckets[buckets.length - 1];
    if (!bucket || bucketSize === 'day' || startOfWeek(day) !== startOfWeek(bucket.from)) {
      bucket = { from: day, to: day, xp: 0, quests: 0, focusMinutes: 0, habitMarks: 0 };
      buckets.push(bucket);
    }
    bucket.to = day;
    bucketOf.set(day, bucket);
  }

  const totals = emptyTotals();
  const previous = emptyTotals();
  /** Adds to the bucket and the period the day falls in; ignores days outside both. */
  const add = (day: string, field: 'xp' | 'quests' | 'focusMinutes' | 'habitMarks', n: number) => {
    const bucket = bucketOf.get(day);
    if (bucket) {
      bucket[field] += n;
      totals[field] += n;
    } else if (day >= previousFrom && day < from) {
      previous[field] += n;
    }
  };

  const byId = new Map(data.ledger.map((entry) => [entry.id, entry]));
  const sources = new Map<string, number>();
  const attributes = new Map<string, number>();
  const skillXp = new Map<string, number>();
  const weekdayXp = new Array<number>(7).fill(0);
  const activeDays = new Set<string>();
  const previousActiveDays = new Set<string>();
  const bump = (map: Map<string, number>, key: string, n: number) =>
    map.set(key, (map.get(key) ?? 0) + n);

  for (const entry of data.ledger) {
    const day = local(entry.createdAt);
    add(day, 'xp', entry.amount);
    if (entry.amount > 0 && day >= previousFrom && day < from) previousActiveDays.add(day);
    if (!bucketOf.has(day)) continue;
    if (entry.amount > 0) activeDays.add(day);
    weekdayXp[weekdayOf(day) - 1]! += entry.amount;
    const source =
      entry.sourceKind === 'reversal' && entry.reversesId
        ? (byId.get(entry.reversesId)?.sourceKind ?? 'reversal')
        : entry.sourceKind;
    bump(sources, source, entry.amount);
    if (entry.attribute) bump(attributes, entry.attribute, entry.amount);
    const skillIds = entry.skillIds ?? [];
    for (const id of skillIds) bump(skillXp, id, entry.amount / skillIds.length);
  }
  for (const item of data.completions) {
    if (item.undoneAt === null) add(local(item.completedAt), 'quests', 1);
  }
  for (const item of data.focusSessions)
    add(local(item.endedAt), 'focusMinutes', item.focusedMinutes);
  for (const item of data.habitCompletions) {
    if (item.undoneAt === null) add(item.dayKey, 'habitMarks', 1);
  }
  totals.activeDays = activeDays.size;
  previous.activeDays = previousActiveDays.size;

  const weekdayCount = new Array<number>(7).fill(0);
  for (let day = from; day <= to; day = addDays(day, 1)) weekdayCount[weekdayOf(day) - 1]! += 1;
  const names = new Map(skills.map((skill) => [skill.id, skill.name]));

  return {
    from,
    to,
    days,
    bucketSize,
    totals,
    previous,
    buckets,
    bySource: ranked(sources, 'source'),
    byAttribute: ranked(attributes, 'attribute'),
    // Deleted skills keep their XP in the ledger but have no name to show.
    bySkill: ranked(skillXp, 'skillId')
      .filter((row) => names.has(row.skillId))
      .map((row) => ({ ...row, name: names.get(row.skillId)! })),
    byWeekday: weekdayXp.map((xp, index) => ({
      weekday: index + 1,
      xp,
      days: weekdayCount[index]!,
      average: weekdayCount[index]! > 0 ? Math.round(xp / weekdayCount[index]!) : 0,
    })),
  };
}
