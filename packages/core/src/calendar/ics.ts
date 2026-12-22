/**
 * iCalendar (RFC 5545) import and export — the subset this calendar can represent:
 * single and all-day events, daily and weekly repeats. Imported text is untrusted:
 * it is parsed defensively, size-limited, and every event is validated before use.
 */
import { calendarEventInputSchema, type CalendarEvent, type CalendarEventInput } from '../model';
import { addDays, dayKey, localTimeOf } from '../time';

const WEEKDAYS = ['MO', 'TU', 'WE', 'TH', 'FR', 'SA', 'SU'] as const;
export const ICS_MAX_BYTES = 2_000_000;
export const ICS_MAX_EVENTS = 1000;

const escapeText = (text: string): string =>
  text.replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/,/g, '\\,').replace(/;/g, '\\;');

const unescapeText = (text: string): string =>
  text.replace(/\\([nN,;\\])/g, (_, char: string) => (char === 'n' || char === 'N' ? '\n' : char));

const compact = (day: string): string => day.replace(/-/g, '');
const stamp = (date: Date): string => `${date.toISOString().replace(/[-:]/g, '').slice(0, 15)}Z`;

/** Lines longer than 75 octets are folded, as the format requires. */
function fold(line: string): string {
  const chunks: string[] = [];
  let rest = line;
  while (rest.length > 73) {
    chunks.push(rest.slice(0, 73));
    rest = ` ${rest.slice(73)}`;
  }
  chunks.push(rest);
  return chunks.join('\r\n');
}

export function exportIcs(events: readonly CalendarEvent[], timeZone: string, now: Date): string {
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//SYSTEM Personal Evolution//EN'];
  for (const event of events) {
    lines.push('BEGIN:VEVENT', `UID:${event.id}@system.local`, `DTSTAMP:${stamp(now)}`);
    if (event.allDay || !event.startTime || !event.endTime) {
      lines.push(`DTSTART;VALUE=DATE:${compact(event.date)}`);
      lines.push(`DTEND;VALUE=DATE:${compact(addDays(event.date, 1))}`);
    } else {
      const time = (value: string): string => `${value.replace(':', '')}00`;
      lines.push(`DTSTART;TZID=${timeZone}:${compact(event.date)}T${time(event.startTime)}`);
      lines.push(`DTEND;TZID=${timeZone}:${compact(event.date)}T${time(event.endTime)}`);
    }
    if (event.repeat !== 'none') {
      const parts = [`FREQ=${event.repeat === 'daily' ? 'DAILY' : 'WEEKLY'}`];
      if (event.repeat === 'weekly') {
        parts.push(`BYDAY=${event.days.map((day) => WEEKDAYS[day - 1]).join(',')}`);
      }
      if (event.until) parts.push(`UNTIL=${compact(event.until)}T235959Z`);
      lines.push(`RRULE:${parts.join(';')}`);
      for (const skipped of event.skipDates) lines.push(`EXDATE;VALUE=DATE:${compact(skipped)}`);
    }
    lines.push(`SUMMARY:${escapeText(event.title)}`);
    if (event.notes) lines.push(`DESCRIPTION:${escapeText(event.notes)}`);
    lines.push(`CATEGORIES:${event.category.toUpperCase()}`, 'END:VEVENT');
  }
  lines.push('END:VCALENDAR');
  return `${lines.map(fold).join('\r\n')}\r\n`;
}

interface Property {
  name: string;
  params: Record<string, string>;
  value: string;
}

function parseLine(line: string): Property | null {
  const colon = line.indexOf(':');
  if (colon < 1) return null;
  const [name = '', ...rawParams] = line.slice(0, colon).split(';');
  const params: Record<string, string> = {};
  for (const raw of rawParams) {
    const equals = raw.indexOf('=');
    if (equals > 0) params[raw.slice(0, equals).toUpperCase()] = raw.slice(equals + 1);
  }
  return { name: name.toUpperCase(), params, value: line.slice(colon + 1) };
}

interface Moment {
  date: string;
  /** null for a date without a time. */
  time: string | null;
}

function parseMoment(property: Property, timeZone: string): Moment | null {
  const match = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?$/.exec(
    property.value.trim(),
  );
  if (!match) return null;
  const [, year, month, day, hour, minute, , utc] = match;
  const date = `${year}-${month}-${day}`;
  if (hour === undefined || minute === undefined) return { date, time: null };
  if (utc) {
    const instant = new Date(`${date}T${hour}:${minute}:00Z`);
    if (Number.isNaN(instant.getTime())) return null;
    return { date: dayKey(instant, timeZone), time: localTimeOf(instant, timeZone) };
  }
  // A time with a TZID or without any zone is taken as wall-clock time.
  return { date, time: `${hour}:${minute}` };
}

export interface IcsImport {
  events: CalendarEventInput[];
  /** Entries that could not be represented and were left out. */
  skipped: number;
  /** Repeat rules this calendar does not support; those events were imported once. */
  simplified: number;
}

export class IcsFormatError extends Error {
  constructor(readonly reason: 'too-large' | 'not-calendar') {
    super(`Cannot read calendar file: ${reason}`);
    this.name = 'IcsFormatError';
  }
}

/** Reads events from iCalendar text. Times in UTC are shown in `timeZone`. */
export function parseIcs(text: string, timeZone: string): IcsImport {
  if (text.length > ICS_MAX_BYTES) throw new IcsFormatError('too-large');
  if (!/BEGIN:VCALENDAR/i.test(text)) throw new IcsFormatError('not-calendar');

  // Unfold continuation lines, then read property by property.
  const lines = text
    .replace(/\r\n?/g, '\n')
    .replace(/\n[ \t]/g, '')
    .split('\n');
  const result: IcsImport = { events: [], skipped: 0, simplified: 0 };
  let current: Property[] | null = null;

  for (const line of lines) {
    const upper = line.trim().toUpperCase();
    if (upper === 'BEGIN:VEVENT') {
      current = [];
    } else if (upper === 'END:VEVENT' && current) {
      const event = toEvent(current, timeZone, result);
      current = null;
      if (!event) result.skipped += 1;
      else if (result.events.length < ICS_MAX_EVENTS) result.events.push(event);
      else result.skipped += 1;
    } else if (current) {
      const property = parseLine(line);
      if (property) current.push(property);
    }
  }
  return result;
}

function toEvent(
  properties: Property[],
  timeZone: string,
  report: IcsImport,
): CalendarEventInput | null {
  const find = (name: string): Property | undefined =>
    properties.find((property) => property.name === name);
  const startProperty = find('DTSTART');
  const start = startProperty ? parseMoment(startProperty, timeZone) : null;
  if (!start) return null;
  const endProperty = find('DTEND');
  const end = endProperty ? parseMoment(endProperty, timeZone) : null;

  const allDay = start.time === null;
  let endTime: string | null = null;
  if (!allDay && start.time) {
    // Events that run past midnight are cut at the end of their first day.
    endTime = end?.time && end.date === start.date && end.time > start.time ? end.time : null;
    if (!endTime) {
      const [hour = 0, minute = 0] = start.time.split(':').map(Number);
      const total = Math.min(hour * 60 + minute + 60, 23 * 60 + 59);
      endTime = `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
      if (endTime <= start.time) return null;
    }
  }

  let repeat: CalendarEventInput['repeat'] = 'none';
  let days: number[] = [];
  let until: string | null = null;
  const rule = find('RRULE');
  if (rule) {
    const parts = Object.fromEntries(
      rule.value.split(';').map((part) => {
        const [key = '', value = ''] = part.split('=');
        return [key.toUpperCase(), value.toUpperCase()];
      }),
    ) as Record<string, string | undefined>;
    const plain = (parts.INTERVAL ?? '1') === '1' && !parts.COUNT && !parts.BYMONTHDAY;
    if (plain && parts.FREQ === 'DAILY') {
      repeat = 'daily';
    } else if (plain && parts.FREQ === 'WEEKLY') {
      repeat = 'weekly';
      days = (parts.BYDAY ?? '')
        .split(',')
        .map((code) => WEEKDAYS.indexOf(code as (typeof WEEKDAYS)[number]) + 1)
        .filter((day) => day > 0);
    } else {
      report.simplified += 1;
    }
    const untilMatch = /^(\d{4})(\d{2})(\d{2})/.exec(parts.UNTIL ?? '');
    if (repeat !== 'none' && untilMatch) {
      until = `${untilMatch[1]}-${untilMatch[2]}-${untilMatch[3]}`;
    }
  }

  const summary = unescapeText(find('SUMMARY')?.value ?? '').trim();
  const parsed = calendarEventInputSchema.safeParse({
    title: (summary || '—').slice(0, 120),
    notes: unescapeText(find('DESCRIPTION')?.value ?? '').slice(0, 2000),
    category: 'other',
    date: start.date,
    allDay,
    startTime: allDay ? null : start.time,
    endTime: allDay ? null : endTime,
    repeat,
    days,
    until,
    questId: null,
  });
  return parsed.success ? parsed.data : null;
}
