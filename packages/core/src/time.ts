import type { Recurrence } from './model';

export function newId(): string {
  return globalThis.crypto.randomUUID();
}

export function isValidTimeZone(timeZone: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone });
    return true;
  } catch {
    return false;
  }
}

interface LocalDate {
  year: number;
  month: number;
  day: number;
}

/** Calendar date of `date` as seen in `timeZone`. */
export function localDate(date: Date, timeZone: string): LocalDate {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const read = (type: string): number =>
    Number(parts.find((part) => part.type === type)?.value ?? Number.NaN);
  return { year: read('year'), month: read('month'), day: read('day') };
}

const pad = (value: number): string => String(value).padStart(2, '0');

/** `YYYY-MM-DD` in the given time zone. */
export function dayKey(date: Date, timeZone: string): string {
  const { year, month, day } = localDate(date, timeZone);
  return `${year}-${pad(month)}-${pad(day)}`;
}

/** `YYYY-MM` in the given time zone. */
export function monthKey(date: Date, timeZone: string): string {
  const { year, month } = localDate(date, timeZone);
  return `${year}-${pad(month)}`;
}

/** ISO-8601 week key (`YYYY-Www`, weeks start on Monday) in the given time zone. */
export function weekKey(date: Date, timeZone: string): string {
  const { year, month, day } = localDate(date, timeZone);
  const utc = new Date(Date.UTC(year, month - 1, day));
  const weekday = utc.getUTCDay() || 7; // Mon=1 … Sun=7
  utc.setUTCDate(utc.getUTCDate() + 4 - weekday); // Thursday of this ISO week
  const isoYear = utc.getUTCFullYear();
  const yearStart = Date.UTC(isoYear, 0, 1);
  const week = Math.ceil(((utc.getTime() - yearStart) / 86_400_000 + 1) / 7);
  return `${isoYear}-W${pad(week)}`;
}

/** The period a completion belongs to. Non-recurring quests have a single period. */
export function periodKey(recurrence: Recurrence, date: Date, timeZone: string): string {
  switch (recurrence) {
    case 'daily':
      return dayKey(date, timeZone);
    case 'weekly':
      return weekKey(date, timeZone);
    case 'monthly':
      return monthKey(date, timeZone);
    case 'none':
      return 'once';
  }
}

// ── Calendar-day arithmetic on `YYYY-MM-DD` keys (no time zone involved) ─────

function utcOf(day: string): Date {
  return new Date(`${day}T00:00:00Z`);
}

/** The day `count` days after `day` (negative goes back). */
export function addDays(day: string, count: number): string {
  const date = utcOf(day);
  date.setUTCDate(date.getUTCDate() + count);
  return date.toISOString().slice(0, 10);
}

/** ISO weekday (1 = Monday … 7 = Sunday) of a calendar day. */
export function weekdayOf(day: string): number {
  return utcOf(day).getUTCDay() || 7;
}

/** Monday of the week `day` belongs to. */
export function startOfWeek(day: string): string {
  return addDays(day, 1 - weekdayOf(day));
}

/** Whole days from `from` to `to` (negative when `to` is earlier). */
export function daysBetween(from: string, to: string): number {
  return Math.round((utcOf(to).getTime() - utcOf(from).getTime()) / 86_400_000);
}

/** Minutes since midnight for an `HH:MM` time. */
export function minutesOf(time: string): number {
  return Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
}

/** `HH:MM` for minutes since midnight. */
export function timeOf(minutes: number): string {
  const clamped = Math.max(0, Math.min(24 * 60 - 1, Math.round(minutes)));
  return `${pad(Math.floor(clamped / 60))}:${pad(clamped % 60)}`;
}

/** Wall-clock `HH:MM` of `date` as seen in `timeZone`. */
export function localTimeOf(date: Date, timeZone: string): string {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date);
  const read = (type: string): string => parts.find((part) => part.type === type)?.value ?? '00';
  return `${read('hour')}:${read('minute')}`;
}
