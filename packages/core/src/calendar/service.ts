/**
 * Calendar Engine. Events are stored in wall-clock time (a day plus HH:MM), so a class at
 * 07:30 stays at 07:30 whatever the device time zone does. Repeats are expanded on demand.
 */
import {
  calendarEventInputSchema,
  calendarEventSchema,
  type CalendarEvent,
  type CalendarEventInput,
  type Language,
} from '../model';
import type { StorageAdapter } from '../ports';
import { addDays, daysBetween, minutesOf, newId, weekdayOf } from '../time';

export class EventNotFoundError extends Error {
  constructor(id: string) {
    super(`Calendar event ${id} not found`);
    this.name = 'EventNotFoundError';
  }
}

function normalise(input: CalendarEventInput): CalendarEventInput {
  const clean = calendarEventInputSchema.parse(input);
  const days = clean.repeat === 'weekly' ? [...new Set(clean.days)].sort() : [];
  return {
    ...clean,
    startTime: clean.allDay ? null : clean.startTime,
    endTime: clean.allDay ? null : clean.endTime,
    // A weekly repeat with no days chosen repeats on the weekday it starts on.
    days: clean.repeat === 'weekly' && days.length === 0 ? [weekdayOf(clean.date)] : days,
    until: clean.repeat === 'none' ? null : clean.until,
  };
}

export async function createEvent(
  storage: StorageAdapter,
  input: CalendarEventInput,
  now: Date,
  id: string = newId(),
): Promise<CalendarEvent> {
  const iso = now.toISOString();
  const event = calendarEventSchema.parse({
    ...normalise(input),
    id,
    skipDates: [],
    createdAt: iso,
    updatedAt: iso,
  });
  await storage.put('calendarEvents', event);
  return event;
}

export async function updateEvent(
  storage: StorageAdapter,
  id: string,
  input: CalendarEventInput,
  now: Date,
): Promise<CalendarEvent> {
  return storage.transaction(async (tx) => {
    const current = await tx.get('calendarEvents', id);
    if (!current) throw new EventNotFoundError(id);
    const next = calendarEventSchema.parse({
      ...current,
      ...normalise(input),
      updatedAt: now.toISOString(),
    });
    await tx.put('calendarEvents', next);
    return next;
  });
}

/** Adds many events at once, all or nothing. Used by the iCalendar import. */
export async function importEvents(
  storage: StorageAdapter,
  inputs: readonly CalendarEventInput[],
  now: Date,
): Promise<number> {
  const iso = now.toISOString();
  const events = inputs.map((input) =>
    calendarEventSchema.parse({
      ...normalise(input),
      id: newId(),
      skipDates: [],
      createdAt: iso,
      updatedAt: iso,
    }),
  );
  await storage.transaction(async (tx) => {
    for (const event of events) await tx.put('calendarEvents', event);
  });
  return events.length;
}

export async function deleteEvent(storage: StorageAdapter, id: string): Promise<void> {
  await storage.delete('calendarEvents', id);
}

/** Removes one occurrence of a repeating event and keeps the rest. */
export async function skipOccurrence(
  storage: StorageAdapter,
  id: string,
  date: string,
  now: Date,
): Promise<CalendarEvent> {
  return storage.transaction(async (tx) => {
    const current = await tx.get('calendarEvents', id);
    if (!current) throw new EventNotFoundError(id);
    const next = calendarEventSchema.parse({
      ...current,
      skipDates: [...new Set([...current.skipDates, date])].sort().slice(-1000),
      updatedAt: now.toISOString(),
    });
    await tx.put('calendarEvents', next);
    return next;
  });
}

// ── Occurrences ──────────────────────────────────────────────────────────────

export interface Occurrence {
  event: CalendarEvent;
  date: string;
  /** Minutes since midnight; all-day events span the whole day. */
  start: number;
  end: number;
}

/** Whether `event` happens on `date`. */
export function occursOn(event: CalendarEvent, date: string): boolean {
  if (date < event.date) return false;
  if (event.repeat === 'none') return date === event.date;
  if (event.until !== null && date > event.until) return false;
  if (event.skipDates.includes(date)) return false;
  return event.repeat === 'daily' || event.days.includes(weekdayOf(date));
}

function occurrence(event: CalendarEvent, date: string): Occurrence {
  return {
    event,
    date,
    start: event.allDay || !event.startTime ? 0 : minutesOf(event.startTime),
    end: event.allDay || !event.endTime ? 24 * 60 : minutesOf(event.endTime),
  };
}

/** Every occurrence from `from` to `to` inclusive, in chronological order. */
export function occurrencesInRange(
  events: readonly CalendarEvent[],
  from: string,
  to: string,
): Occurrence[] {
  const result: Occurrence[] = [];
  const span = Math.min(daysBetween(from, to), 800);
  for (let offset = 0; offset <= span; offset += 1) {
    const date = addDays(from, offset);
    for (const event of events) {
      if (occursOn(event, date)) result.push(occurrence(event, date));
    }
  }
  return result.sort(
    (a, b) =>
      a.date.localeCompare(b.date) ||
      Number(b.event.allDay) - Number(a.event.allDay) ||
      a.start - b.start ||
      a.event.title.localeCompare(b.event.title),
  );
}

// ── Load of a day: how much time is taken and how much is left ───────────────

export interface TimeSlot {
  start: number;
  end: number;
}

export interface DayLoad {
  busyMinutes: number;
  freeMinutes: number;
  /** Free stretches of at least `minSlot` minutes inside the waking day. */
  freeSlots: TimeSlot[];
}

export interface DayBounds {
  /** Waking day, minutes since midnight. */
  dayStart: number;
  dayEnd: number;
  minSlot: number;
}

export const DEFAULT_DAY_BOUNDS: DayBounds = { dayStart: 6 * 60, dayEnd: 23 * 60, minSlot: 30 };

/** Time taken by timed events of one day (overlaps counted once) and what remains free. */
export function dayLoad(
  occurrences: readonly Occurrence[],
  bounds: DayBounds = DEFAULT_DAY_BOUNDS,
): DayLoad {
  const intervals = occurrences
    .filter((item) => !item.event.allDay)
    .map((item) => ({
      start: Math.max(item.start, bounds.dayStart),
      end: Math.min(item.end, bounds.dayEnd),
    }))
    .filter((item) => item.end > item.start)
    .sort((a, b) => a.start - b.start);

  const merged: TimeSlot[] = [];
  for (const interval of intervals) {
    const last = merged[merged.length - 1];
    if (last && interval.start <= last.end) last.end = Math.max(last.end, interval.end);
    else merged.push({ ...interval });
  }

  const freeSlots: TimeSlot[] = [];
  let cursor = bounds.dayStart;
  for (const interval of merged) {
    if (interval.start - cursor >= bounds.minSlot) {
      freeSlots.push({ start: cursor, end: interval.start });
    }
    cursor = interval.end;
  }
  if (bounds.dayEnd - cursor >= bounds.minSlot)
    freeSlots.push({ start: cursor, end: bounds.dayEnd });

  const busyMinutes = merged.reduce((sum, item) => sum + item.end - item.start, 0);
  return { busyMinutes, freeMinutes: bounds.dayEnd - bounds.dayStart - busyMinutes, freeSlots };
}

/** Timed occurrences that overlap `candidate` during its first four weeks. */
export function findConflicts(
  events: readonly CalendarEvent[],
  candidate: CalendarEventInput,
  ignoreId: string | null = null,
): Occurrence[] {
  if (candidate.allDay || !candidate.startTime || !candidate.endTime) return [];
  const probe = calendarEventSchema.parse({
    ...normalise(candidate),
    id: 'candidate',
    skipDates: [],
    createdAt: new Date(0).toISOString(),
    updatedAt: new Date(0).toISOString(),
  });
  const others = events.filter((event) => event.id !== ignoreId && !event.allDay);
  const horizon = probe.repeat === 'none' ? probe.date : addDays(probe.date, 27);
  const seen = new Set<string>();
  const conflicts: Occurrence[] = [];
  for (const mine of occurrencesInRange([probe], probe.date, horizon)) {
    for (const other of occurrencesInRange(others, mine.date, mine.date)) {
      if (other.start < mine.end && mine.start < other.end && !seen.has(other.event.id)) {
        seen.add(other.event.id);
        conflicts.push(other);
      }
    }
  }
  return conflicts;
}

// ── The schedule from the brief ──────────────────────────────────────────────

type Text = readonly [en: string, ru: string, uz: string];
const pick = (text: Text, language: Language): string =>
  text[language === 'en' ? 0 : language === 'ru' ? 1 : 2];

const SCHEDULE: readonly {
  key: string;
  title: Text;
  category: CalendarEventInput['category'];
  days: number[];
  startTime: string | null;
  endTime: string | null;
}[] = [
  {
    key: 'commute-to',
    title: ['Commute to school', 'Дорога в школу', 'Maktabga yoʻl'],
    category: 'commute',
    days: [1, 2, 3, 4, 5],
    startTime: '06:30',
    endTime: '07:30',
  },
  {
    key: 'school',
    title: ['School', 'Школа', 'Maktab'],
    category: 'school',
    days: [1, 2, 3, 4, 5],
    startTime: '07:30',
    endTime: '17:00',
  },
  {
    key: 'commute-back',
    title: ['Commute home', 'Дорога домой', 'Uyga yoʻl'],
    category: 'commute',
    days: [1, 2, 3, 4, 5],
    startTime: '17:00',
    endTime: '18:00',
  },
  {
    key: 'karate',
    title: ['Karate', 'Каратэ', 'Karate'],
    category: 'training',
    days: [1, 3, 5],
    startTime: '20:00',
    endTime: '22:00',
  },
  {
    key: 'sunday',
    title: [
      'Family, shopping, cleaning',
      'Семья, покупки, уборка',
      'Oila, xaridlar, yigʻishtirish',
    ],
    category: 'family',
    days: [7],
    startTime: null,
    endTime: null,
  },
];

export const SCHEDULE_TEMPLATE_SIZE = SCHEDULE.length;

/**
 * Adds the weekly routine from the brief as ordinary, editable events starting on `from`.
 * Entries that already exist are left alone, so calling it twice adds nothing.
 */
export async function addScheduleTemplate(
  storage: StorageAdapter,
  language: Language,
  from: string,
  now: Date,
): Promise<number> {
  return storage.transaction(async (tx) => {
    const iso = now.toISOString();
    let added = 0;
    for (const item of SCHEDULE) {
      const id = `schedule-${item.key}`;
      if (await tx.get('calendarEvents', id)) continue;
      await tx.put(
        'calendarEvents',
        calendarEventSchema.parse({
          id,
          title: pick(item.title, language),
          notes: '',
          category: item.category,
          date: from,
          allDay: item.startTime === null,
          startTime: item.startTime,
          endTime: item.endTime,
          repeat: 'weekly',
          days: item.days,
          until: null,
          questId: null,
          skipDates: [],
          createdAt: iso,
          updatedAt: iso,
        }),
      );
      added += 1;
    }
    return added;
  });
}
