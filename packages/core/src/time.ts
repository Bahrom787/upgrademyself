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
