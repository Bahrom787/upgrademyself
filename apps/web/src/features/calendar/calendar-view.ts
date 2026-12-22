import { type EventCategory, type Language, type Occurrence, timeOf } from '@system/core';

const LOCALES: Record<Language, string> = { ru: 'ru-RU', en: 'en-GB', uz: 'uz-Latn-UZ' };

/** Colour of an event category, built from theme tokens so every theme stays readable. */
export const CATEGORY_COLOR: Record<EventCategory, string> = {
  school: 'var(--sys-primary)',
  commute: 'var(--sys-muted)',
  training: 'var(--sys-warn)',
  study: 'var(--sys-accent)',
  project: 'color-mix(in oklab, var(--sys-primary) 45%, var(--sys-success))',
  family: 'color-mix(in oklab, var(--sys-warn) 45%, var(--sys-danger))',
  rest: 'var(--sys-success)',
  other: 'color-mix(in oklab, var(--sys-fg) 55%, var(--sys-bg))',
};

function utc(day: string): Date {
  return new Date(`${day}T00:00:00Z`);
}

export function formatLongDay(day: string, language: Language): string {
  return new Intl.DateTimeFormat(LOCALES[language], {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    timeZone: 'UTC',
  }).format(utc(day));
}

export function formatShortDay(day: string, language: Language): string {
  return new Intl.DateTimeFormat(LOCALES[language], {
    weekday: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  }).format(utc(day));
}

export function formatMonth(day: string, language: Language, withYear = true): string {
  return new Intl.DateTimeFormat(LOCALES[language], {
    month: 'long',
    ...(withYear ? { year: 'numeric' } : {}),
    timeZone: 'UTC',
  }).format(utc(day));
}

export function formatRange(from: string, to: string, language: Language): string {
  const format = new Intl.DateTimeFormat(LOCALES[language], {
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  });
  return `${format.format(utc(from))} – ${format.format(utc(to))}`;
}

export function timeRange(occurrence: Occurrence): string {
  return `${timeOf(occurrence.start)}–${timeOf(occurrence.end)}`;
}

/** "3 ч 30 мин" style duration, built from translated unit labels. */
export function formatDuration(minutes: number, hours: string, mins: string): string {
  const whole = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (whole === 0) return `${rest} ${mins}`;
  return rest === 0 ? `${whole} ${hours}` : `${whole} ${hours} ${rest} ${mins}`;
}

export interface Placed {
  occurrence: Occurrence;
  /** Column among overlapping events, and how many columns the group has. */
  column: number;
  columns: number;
}

/** Lays timed occurrences of one day side by side where they overlap. */
export function placeDay(occurrences: readonly Occurrence[]): Placed[] {
  const timed = occurrences
    .filter((item) => !item.event.allDay)
    .sort((a, b) => a.start - b.start || b.end - a.end);
  const placed: Placed[] = [];
  let group: Placed[] = [];
  let groupEnd = -1;
  const closeGroup = (): void => {
    const columns = Math.max(1, ...group.map((item) => item.column + 1));
    for (const item of group) item.columns = columns;
    group = [];
  };
  for (const occurrence of timed) {
    if (occurrence.start >= groupEnd) closeGroup();
    const taken = new Set(
      group.filter((item) => item.occurrence.end > occurrence.start).map((item) => item.column),
    );
    let column = 0;
    while (taken.has(column)) column += 1;
    const item: Placed = { occurrence, column, columns: 1 };
    group.push(item);
    placed.push(item);
    groupEnd = Math.max(groupEnd, occurrence.end);
  }
  closeGroup();
  return placed;
}
