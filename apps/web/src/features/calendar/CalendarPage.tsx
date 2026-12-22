import {
  addDays,
  dayKey,
  dayLoad,
  IcsFormatError,
  ICS_MAX_BYTES,
  localTimeOf,
  minutesOf,
  occurrencesInRange,
  parseIcs,
  startOfWeek,
  timeOf,
  weekdayOf,
  type IcsImport,
  type Language,
  type Occurrence,
  type Quest,
} from '@system/core';
import { CalendarPlus, ChevronLeft, ChevronRight, Download, Plus, Upload } from 'lucide-react';
import { useMemo, useRef, useState, type CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { useActions } from '@/data/actions';
import { useCalendarEvents, useQuests, useSettings } from '@/data/queries';
import { useUi } from '@/data/ui-store';
import { useNow } from '@/data/use-now';
import { weekdayNames } from '@/features/habits/HabitEditor';
import { Button } from '@/ui/Button';
import { cn } from '@/ui/cn';
import { Dialog } from '@/ui/Dialog';
import { PageHeader, Panel, PanelTitle } from '@/ui/Panel';
import {
  CATEGORY_COLOR,
  formatDuration,
  formatLongDay,
  formatMonth,
  formatRange,
  formatShortDay,
  placeDay,
  timeRange,
} from './calendar-view';

const VIEWS = ['day', 'week', 'month', 'year', 'agenda'] as const;
type View = (typeof VIEWS)[number];
const VIEW_KEY = 'system.calendar-view';
const HOUR_PX = 44;

function storedView(): View {
  try {
    const value = window.localStorage.getItem(VIEW_KEY);
    if (VIEWS.includes(value as View)) return value as View;
  } catch {
    // Fall through to the default.
  }
  return window.matchMedia('(min-width: 1024px)').matches ? 'week' : 'day';
}

/** First day of the month `count` months away from the month of `day`. */
function shiftMonth(day: string, count: number): string {
  const date = new Date(`${day.slice(0, 7)}-01T00:00:00Z`);
  date.setUTCMonth(date.getUTCMonth() + count);
  return date.toISOString().slice(0, 10);
}

function eventStyle(occurrence: Occurrence): CSSProperties {
  const color = CATEGORY_COLOR[occurrence.event.category];
  return {
    borderColor: color,
    background: `color-mix(in oklab, ${color} 16%, var(--sys-panel-solid))`,
  };
}

function groupByDay(occurrences: readonly Occurrence[]): Map<string, Occurrence[]> {
  const map = new Map<string, Occurrence[]>();
  for (const item of occurrences) {
    const list = map.get(item.date);
    if (list) list.push(item);
    else map.set(item.date, [item]);
  }
  return map;
}

// ── Day and week: a time grid ────────────────────────────────────────────────

function TimeGrid({
  days,
  byDay,
  deadlines,
  today,
  nowMinutes,
  onPickDay,
}: {
  days: string[];
  byDay: Map<string, Occurrence[]>;
  deadlines: Map<string, Quest[]>;
  today: string;
  nowMinutes: number;
  onPickDay: (day: string) => void;
}) {
  const { t, i18n } = useTranslation();
  const language = i18n.language as Language;
  const openEventEditor = useUi((state) => state.openEventEditor);

  const timed = days.flatMap((day) => (byDay.get(day) ?? []).filter((item) => !item.event.allDay));
  const from = Math.min(6, ...timed.map((item) => Math.floor(item.start / 60)));
  const to = Math.max(23, ...timed.map((item) => Math.ceil(item.end / 60)));
  const hours = Array.from({ length: to - from }, (_, index) => from + index);
  const top = (minutes: number): number => ((minutes - from * 60) / 60) * HOUR_PX;
  const columns = { gridTemplateColumns: `3rem repeat(${days.length}, minmax(0, 1fr))` };

  return (
    <div className={cn(days.length > 1 && 'overflow-x-auto')}>
      <div className={cn(days.length > 1 && 'min-w-[44rem]')} data-testid="time-grid">
        <div className="grid border-b border-line" style={columns}>
          <span />
          {days.map((day) => {
            const allDay = (byDay.get(day) ?? []).filter((item) => item.event.allDay);
            return (
              <div key={day} className="min-w-0 border-l border-line/60 px-1.5 py-2">
                {days.length > 1 && (
                  <button
                    type="button"
                    className={cn(
                      'mb-1 block w-full rounded-md px-1 text-left text-sm first-letter:uppercase hover:bg-fg/5',
                      day === today ? 'font-semibold text-primary' : 'text-muted',
                    )}
                    onClick={() => onPickDay(day)}
                  >
                    {formatShortDay(day, language)}
                  </button>
                )}
                <div className="flex min-h-6 flex-col gap-1">
                  {allDay.map((item) => (
                    <button
                      key={item.event.id}
                      type="button"
                      className="truncate rounded-md border-l-[3px] px-1.5 py-0.5 text-left text-xs"
                      style={eventStyle(item)}
                      onClick={() => openEventEditor(item.event.id, item.date)}
                    >
                      {item.event.title}
                    </button>
                  ))}
                  {(deadlines.get(day) ?? []).map((quest) => (
                    <Link
                      key={quest.id}
                      to="/quests"
                      className="truncate rounded-md border border-dashed border-danger/60 px-1.5 py-0.5 text-xs text-danger"
                    >
                      {t('calendar.deadline')}: {quest.title}
                    </Link>
                  ))}
                </div>
              </div>
            );
          })}
        </div>

        <div className="relative grid" style={{ ...columns, height: hours.length * HOUR_PX }}>
          <div className="relative">
            {hours.map((hour) => (
              <span
                key={hour}
                className="absolute right-2 -translate-y-1/2 text-xs tabular-nums text-muted"
                style={{ top: top(hour * 60) }}
              >
                {hour > from ? `${String(hour).padStart(2, '0')}:00` : ''}
              </span>
            ))}
          </div>
          {days.map((day) => (
            <div key={day} className="relative min-w-0 border-l border-line/60" data-day={day}>
              {hours.map((hour) => (
                <button
                  key={hour}
                  type="button"
                  className="absolute inset-x-0 border-t border-line/40 hover:bg-primary/5"
                  style={{ top: top(hour * 60), height: HOUR_PX }}
                  aria-label={t('calendar.addAt', {
                    day: formatShortDay(day, language),
                    time: timeOf(hour * 60),
                  })}
                  onClick={() =>
                    openEventEditor(null, null, {
                      date: day,
                      startTime: timeOf(hour * 60),
                      endTime: timeOf(Math.min(hour * 60 + 60, 23 * 60 + 59)),
                    })
                  }
                />
              ))}
              {placeDay(byDay.get(day) ?? []).map(({ occurrence, column, columns: count }) => (
                <button
                  key={occurrence.event.id}
                  type="button"
                  data-testid="calendar-event"
                  className="absolute flex flex-col items-stretch justify-start overflow-hidden rounded-md border-l-[3px] px-1.5 py-0.5 text-left text-xs leading-tight hover:brightness-125"
                  style={{
                    ...eventStyle(occurrence),
                    top: top(occurrence.start) + 1,
                    height: Math.max(18, top(occurrence.end) - top(occurrence.start) - 2),
                    left: `calc(${(column / count) * 100}% + 2px)`,
                    width: `calc(${100 / count}% - 4px)`,
                  }}
                  onClick={() => openEventEditor(occurrence.event.id, occurrence.date)}
                >
                  <span className="block truncate font-medium">{occurrence.event.title}</span>
                  {occurrence.end - occurrence.start >= 45 && (
                    <span className="block truncate tabular-nums text-muted">
                      {timeRange(occurrence)}
                    </span>
                  )}
                </button>
              ))}
              {day === today && nowMinutes >= from * 60 && nowMinutes <= to * 60 && (
                <span
                  className="pointer-events-none absolute inset-x-0 border-t-2 border-danger"
                  style={{ top: top(nowMinutes) }}
                  aria-hidden="true"
                />
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/** How much of a day is taken, and free stretches that can be planned in one tap. */
function DaySummary({ day, occurrences }: { day: string; occurrences: Occurrence[] }) {
  const { t } = useTranslation();
  const openEventEditor = useUi((state) => state.openEventEditor);
  const load = dayLoad(occurrences);
  const duration = (minutes: number): string =>
    formatDuration(minutes, t('calendar.hours'), t('calendar.minutes'));

  return (
    <Panel className="p-4" data-testid="day-summary">
      <PanelTitle>{t('calendar.load.title')}</PanelTitle>
      <dl className="grid grid-cols-2 gap-3 text-sm">
        <div>
          <dt className="text-muted">{t('calendar.load.busy')}</dt>
          <dd className="font-display text-lg tabular-nums" data-testid="day-busy">
            {duration(load.busyMinutes)}
          </dd>
        </div>
        <div>
          <dt className="text-muted">{t('calendar.load.free')}</dt>
          <dd className="font-display text-lg tabular-nums text-success" data-testid="day-free">
            {duration(load.freeMinutes)}
          </dd>
        </div>
      </dl>
      {load.freeMinutes < 60 && (
        <p className="mt-3 rounded-lg border border-warn/50 bg-warn/10 px-3 py-2 text-sm">
          {t('calendar.load.dense')}
        </p>
      )}
      <h3 className="mb-2 mt-4 text-sm text-muted">{t('calendar.freeSlots.title')}</h3>
      {load.freeSlots.length === 0 ? (
        <p className="text-sm text-muted">{t('calendar.freeSlots.empty')}</p>
      ) : (
        <ul className="flex flex-col gap-1.5" data-testid="free-slots">
          {load.freeSlots.map((slot) => (
            <li key={slot.start}>
              <button
                type="button"
                className="flex min-h-11 w-full items-center justify-between gap-3 rounded-lg border border-line px-3 text-left text-sm hover:border-primary"
                onClick={() =>
                  openEventEditor(null, null, {
                    date: day,
                    startTime: timeOf(slot.start),
                    endTime: timeOf(Math.min(slot.start + 60, slot.end)),
                  })
                }
              >
                <span className="tabular-nums">
                  {timeOf(slot.start)}–{timeOf(slot.end)}
                </span>
                <span className="text-muted">{duration(slot.end - slot.start)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <p className="mt-3 text-sm text-muted">{t('calendar.freeSlots.hint')}</p>
    </Panel>
  );
}

// ── Month ────────────────────────────────────────────────────────────────────

function MonthGrid({
  cursor,
  byDay,
  deadlines,
  today,
  onPickDay,
}: {
  cursor: string;
  byDay: Map<string, Occurrence[]>;
  deadlines: Map<string, Quest[]>;
  today: string;
  onPickDay: (day: string) => void;
}) {
  const { t, i18n } = useTranslation();
  const language = i18n.language as Language;
  const names = weekdayNames(language);
  const first = startOfWeek(shiftMonth(cursor, 0));
  const month = cursor.slice(0, 7);
  const weeks = Array.from({ length: 6 }, (_, week) =>
    Array.from({ length: 7 }, (_, day) => addDays(first, week * 7 + day)),
  ).filter((week) => week.some((day) => day.startsWith(month)));

  return (
    <div data-testid="month-grid">
      <div className="grid grid-cols-7 border-b border-line text-center text-xs capitalize text-muted">
        {names.map((name) => (
          <span key={name} className="py-2">
            {name}
          </span>
        ))}
      </div>
      {weeks.map((week) => (
        <div key={week[0]} className="grid grid-cols-7">
          {week.map((day) => {
            const items = byDay.get(day) ?? [];
            const due = deadlines.get(day) ?? [];
            return (
              <button
                key={day}
                type="button"
                data-day={day}
                className={cn(
                  'flex min-h-16 min-w-0 flex-col gap-0.5 border-b border-r border-line/50 p-1 text-left hover:bg-fg/5 sm:min-h-24',
                  !day.startsWith(month) && 'opacity-40',
                )}
                aria-label={`${formatLongDay(day, language)}. ${t('calendar.eventsCount', { count: items.length })}`}
                onClick={() => onPickDay(day)}
              >
                <span
                  className={cn(
                    'inline-flex h-6 w-6 items-center justify-center rounded-full text-xs tabular-nums',
                    day === today && 'bg-primary font-semibold text-on-primary',
                  )}
                >
                  {Number(day.slice(8))}
                </span>
                <span className="hidden min-w-0 flex-col gap-0.5 sm:flex">
                  {items.slice(0, 3).map((item) => (
                    <span
                      key={item.event.id}
                      className="truncate rounded border-l-2 px-1 text-[0.6875rem] leading-4"
                      style={eventStyle(item)}
                    >
                      {item.event.title}
                    </span>
                  ))}
                  {items.length > 3 && (
                    <span className="text-[0.6875rem] text-muted">
                      {t('calendar.more', { count: items.length - 3 })}
                    </span>
                  )}
                </span>
                <span className="flex flex-wrap gap-0.5 sm:hidden" aria-hidden="true">
                  {items.slice(0, 4).map((item) => (
                    <span
                      key={item.event.id}
                      className="h-1.5 w-1.5 rounded-full"
                      style={{ background: CATEGORY_COLOR[item.event.category] }}
                    />
                  ))}
                </span>
                {due.length > 0 && (
                  <span className="mt-auto truncate text-[0.6875rem] text-danger">
                    ◆ <span className="max-sm:sr-only">{due[0]?.title}</span>
                  </span>
                )}
              </button>
            );
          })}
        </div>
      ))}
    </div>
  );
}

// ── Year ─────────────────────────────────────────────────────────────────────

function YearGrid({
  year,
  byDay,
  today,
  onPickMonth,
}: {
  year: number;
  byDay: Map<string, Occurrence[]>;
  today: string;
  onPickMonth: (day: string) => void;
}) {
  const { i18n } = useTranslation();
  const language = i18n.language as Language;
  const months = Array.from(
    { length: 12 },
    (_, index) => `${year}-${String(index + 1).padStart(2, '0')}-01`,
  );

  return (
    <div
      className="grid gap-4 p-4 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4"
      data-testid="year-grid"
    >
      {months.map((first) => {
        const offset = weekdayOf(first) - 1;
        const length = new Date(Date.UTC(year, Number(first.slice(5, 7)), 0)).getUTCDate();
        return (
          <section key={first} className="min-w-0">
            <button
              type="button"
              className="mb-1.5 block text-sm font-medium first-letter:uppercase hover:text-primary"
              onClick={() => onPickMonth(first)}
            >
              {formatMonth(first, language, false)}
            </button>
            <div className="grid grid-cols-7 gap-0.5" aria-hidden="true">
              {Array.from({ length: offset }, (_, index) => (
                <span key={`pad-${index}`} />
              ))}
              {Array.from({ length }, (_, index) => {
                const day = addDays(first, index);
                const count = (byDay.get(day) ?? []).length;
                return (
                  <span
                    key={day}
                    title={day}
                    className={cn(
                      'aspect-square rounded-sm',
                      day === today && 'outline outline-1 outline-offset-1 outline-primary',
                    )}
                    style={{
                      background:
                        count === 0
                          ? 'color-mix(in oklab, var(--sys-line) 55%, transparent)'
                          : `color-mix(in oklab, var(--sys-primary) ${Math.min(90, 25 + count * 18)}%, var(--sys-panel-solid))`,
                    }}
                  />
                );
              })}
            </div>
          </section>
        );
      })}
    </div>
  );
}

// ── Agenda ───────────────────────────────────────────────────────────────────

function Agenda({
  days,
  byDay,
  deadlines,
  today,
}: {
  days: string[];
  byDay: Map<string, Occurrence[]>;
  deadlines: Map<string, Quest[]>;
  today: string;
}) {
  const { t, i18n } = useTranslation();
  const language = i18n.language as Language;
  const openEventEditor = useUi((state) => state.openEventEditor);
  const filled = days.filter((day) => byDay.has(day) || deadlines.has(day));
  if (filled.length === 0) {
    return <p className="p-5 text-sm text-muted">{t('calendar.agendaEmpty')}</p>;
  }
  return (
    <ol className="flex flex-col" data-testid="agenda">
      {filled.map((day) => (
        <li
          key={day}
          className="grid gap-x-4 gap-y-1 border-b border-line/50 p-3 sm:grid-cols-[11rem_minmax(0,1fr)]"
        >
          <h3
            className={cn(
              'text-sm first-letter:uppercase',
              day === today ? 'text-primary' : 'text-muted',
            )}
          >
            {formatLongDay(day, language)}
          </h3>
          <ul className="flex min-w-0 flex-col gap-1">
            {(byDay.get(day) ?? []).map((item) => (
              <li key={item.event.id}>
                <button
                  type="button"
                  className="flex min-h-9 w-full items-center gap-3 rounded-md border-l-[3px] px-2 text-left text-sm hover:brightness-125"
                  style={eventStyle(item)}
                  onClick={() => openEventEditor(item.event.id, item.date)}
                >
                  <span className="w-24 shrink-0 tabular-nums text-muted">
                    {item.event.allDay ? t('calendar.allDay') : timeRange(item)}
                  </span>
                  <span className="min-w-0 flex-1 truncate">{item.event.title}</span>
                </button>
              </li>
            ))}
            {(deadlines.get(day) ?? []).map((quest) => (
              <li key={quest.id}>
                <Link
                  to="/quests"
                  className="flex min-h-9 items-center gap-3 px-2 text-sm text-danger"
                >
                  <span className="w-24 shrink-0">{t('calendar.deadline')}</span>
                  <span className="min-w-0 flex-1 truncate">{quest.title}</span>
                </Link>
              </li>
            ))}
          </ul>
        </li>
      ))}
    </ol>
  );
}

// ── Page ─────────────────────────────────────────────────────────────────────

export function CalendarPage() {
  const { t, i18n } = useTranslation();
  const language = i18n.language as Language;
  const settings = useSettings();
  const events = useCalendarEvents();
  const quests = useQuests();
  const actions = useActions();
  const openEventEditor = useUi((state) => state.openEventEditor);
  const pushToast = useUi((state) => state.pushToast);
  const now = useNow();
  const today = dayKey(now, settings.timeZone);
  const nowMinutes = minutesOf(localTimeOf(now, settings.timeZone));

  const [view, setViewState] = useState<View>(storedView);
  const [cursor, setCursor] = useState(today);
  const [incoming, setIncoming] = useState<IcsImport | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  const setView = (next: View): void => {
    setViewState(next);
    try {
      window.localStorage.setItem(VIEW_KEY, next);
    } catch {
      // The choice simply is not remembered.
    }
  };

  const range = useMemo((): {
    from: string;
    to: string;
    label: string;
    step: (dir: 1 | -1) => string;
  } => {
    switch (view) {
      case 'day':
        return {
          from: cursor,
          to: cursor,
          label: formatLongDay(cursor, language),
          step: (dir) => addDays(cursor, dir),
        };
      case 'week': {
        const monday = startOfWeek(cursor);
        return {
          from: monday,
          to: addDays(monday, 6),
          label: formatRange(monday, addDays(monday, 6), language),
          step: (dir) => addDays(cursor, dir * 7),
        };
      }
      case 'month': {
        const first = shiftMonth(cursor, 0);
        return {
          from: addDays(startOfWeek(first), 0),
          to: addDays(startOfWeek(first), 41),
          label: formatMonth(first, language),
          step: (dir) => shiftMonth(cursor, dir),
        };
      }
      case 'year': {
        const year = cursor.slice(0, 4);
        return {
          from: `${year}-01-01`,
          to: `${year}-12-31`,
          label: year,
          step: (dir) => `${Number(year) + dir}-01-01`,
        };
      }
      case 'agenda':
        return {
          from: cursor,
          to: addDays(cursor, 29),
          label: formatRange(cursor, addDays(cursor, 29), language),
          step: (dir) => addDays(cursor, dir * 30),
        };
    }
  }, [view, cursor, language]);

  const byDay = useMemo(
    () => groupByDay(occurrencesInRange(events, range.from, range.to)),
    [events, range.from, range.to],
  );
  const deadlines = useMemo(() => {
    const map = new Map<string, Quest[]>();
    for (const quest of quests) {
      if (!quest.deadline || quest.status === 'completed' || quest.status === 'archived') continue;
      const day = dayKey(new Date(quest.deadline), settings.timeZone);
      map.set(day, [...(map.get(day) ?? []), quest]);
    }
    return map;
  }, [quests, settings.timeZone]);

  const days = Array.from(
    { length: view === 'day' ? 1 : view === 'week' ? 7 : view === 'agenda' ? 30 : 0 },
    (_, index) => addDays(range.from, index),
  );
  const pickDay = (day: string): void => {
    setCursor(day);
    setView('day');
  };

  const readFile = async (file: File | undefined): Promise<void> => {
    if (!file) return;
    if (file.size > ICS_MAX_BYTES) {
      pushToast({ kind: 'error', title: t('calendar.ics.tooLarge') });
      return;
    }
    try {
      const parsed = parseIcs(await file.text(), settings.timeZone);
      if (parsed.events.length === 0) pushToast({ kind: 'error', title: t('calendar.ics.empty') });
      else setIncoming(parsed);
    } catch (error) {
      pushToast({
        kind: 'error',
        title: t(
          error instanceof IcsFormatError && error.reason === 'too-large'
            ? 'calendar.ics.tooLarge'
            : 'calendar.ics.invalid',
        ),
      });
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title={t('nav.calendar')}
        lead={t('calendar.lead')}
        actions={
          <>
            <Button onClick={() => void actions.addSchedule(startOfWeek(today))}>
              <CalendarPlus className="h-4 w-4" aria-hidden="true" />
              {t('calendar.schedule.open')}
            </Button>
            <Button variant="primary" onClick={() => openEventEditor(null, null, { date: cursor })}>
              <Plus className="h-5 w-5" aria-hidden="true" />
              {t('calendar.new')}
            </Button>
          </>
        }
      />

      <div className="flex flex-wrap items-center gap-2">
        <div
          className="flex max-w-full overflow-x-auto rounded-[calc(var(--sys-radius)*0.7)] border border-line p-0.5"
          role="group"
          aria-label={t('calendar.viewLabel')}
        >
          {VIEWS.map((id) => (
            <button
              key={id}
              type="button"
              aria-pressed={view === id}
              className={cn(
                'h-10 shrink-0 rounded-[calc(var(--sys-radius)*0.5)] px-3 text-sm',
                view === id ? 'bg-primary/15 text-primary' : 'text-muted hover:text-fg',
              )}
              onClick={() => setView(id)}
            >
              {t(`calendar.view.${id}`)}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-1">
          <Button
            size="icon"
            variant="ghost"
            aria-label={t('calendar.prev')}
            onClick={() => setCursor(range.step(-1))}
          >
            <ChevronLeft className="h-5 w-5" aria-hidden="true" />
          </Button>
          <Button size="sm" onClick={() => setCursor(today)}>
            {t('calendar.today')}
          </Button>
          <Button
            size="icon"
            variant="ghost"
            aria-label={t('calendar.next')}
            onClick={() => setCursor(range.step(1))}
          >
            <ChevronRight className="h-5 w-5" aria-hidden="true" />
          </Button>
        </div>
        <h2
          className="min-w-0 flex-1 text-base first-letter:uppercase"
          data-testid="calendar-period"
        >
          {range.label}
        </h2>
        <div className="flex gap-1">
          <input
            ref={fileInput}
            type="file"
            accept=".ics,text/calendar"
            className="sr-only"
            aria-label={t('calendar.ics.import')}
            onChange={(event) => {
              void readFile(event.target.files?.[0]);
              event.target.value = '';
            }}
          />
          <Button size="sm" variant="ghost" onClick={() => fileInput.current?.click()}>
            <Upload className="h-4 w-4" aria-hidden="true" />
            {t('calendar.ics.import')}
          </Button>
          <Button
            size="sm"
            variant="ghost"
            disabled={events.length === 0}
            onClick={() => void actions.exportCalendar(settings.timeZone)}
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            {t('calendar.ics.export')}
          </Button>
        </div>
      </div>

      {view === 'day' ? (
        <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_20rem]">
          <Panel className="order-2 overflow-hidden lg:order-1">
            <TimeGrid
              days={days}
              byDay={byDay}
              deadlines={deadlines}
              today={today}
              nowMinutes={nowMinutes}
              onPickDay={pickDay}
            />
          </Panel>
          <div className="order-1 lg:order-2">
            <DaySummary day={cursor} occurrences={byDay.get(cursor) ?? []} />
          </div>
        </div>
      ) : (
        <Panel className="overflow-hidden">
          {view === 'week' && (
            <TimeGrid
              days={days}
              byDay={byDay}
              deadlines={deadlines}
              today={today}
              nowMinutes={nowMinutes}
              onPickDay={pickDay}
            />
          )}
          {view === 'month' && (
            <MonthGrid
              cursor={cursor}
              byDay={byDay}
              deadlines={deadlines}
              today={today}
              onPickDay={pickDay}
            />
          )}
          {view === 'year' && (
            <YearGrid
              year={Number(cursor.slice(0, 4))}
              byDay={byDay}
              today={today}
              onPickMonth={(day) => {
                setCursor(day);
                setView('month');
              }}
            />
          )}
          {view === 'agenda' && (
            <Agenda days={days} byDay={byDay} deadlines={deadlines} today={today} />
          )}
        </Panel>
      )}

      <Dialog
        open={incoming !== null}
        onOpenChange={(open) => !open && setIncoming(null)}
        title={t('calendar.ics.previewTitle')}
        description={t('calendar.ics.previewBody')}
        size="sm"
        footer={
          <>
            <Button variant="ghost" onClick={() => setIncoming(null)}>
              {t('common.cancel')}
            </Button>
            <Button
              variant="primary"
              onClick={() => {
                if (incoming) void actions.importEvents(incoming.events);
                setIncoming(null);
              }}
            >
              {t('calendar.ics.confirm', { count: incoming?.events.length ?? 0 })}
            </Button>
          </>
        }
      >
        {incoming && (
          <div className="flex flex-col gap-3 text-sm" data-testid="ics-preview">
            {(incoming.skipped > 0 || incoming.simplified > 0) && (
              <p className="text-muted">
                {t('calendar.ics.notes', {
                  skipped: incoming.skipped,
                  simplified: incoming.simplified,
                })}
              </p>
            )}
            <ul className="flex flex-col divide-y divide-line/60">
              {incoming.events.slice(0, 8).map((event, index) => (
                <li key={index} className="flex gap-3 py-1.5">
                  <span className="w-24 shrink-0 tabular-nums text-muted">{event.date}</span>
                  <span className="min-w-0 flex-1 break-words">{event.title}</span>
                </li>
              ))}
            </ul>
            {incoming.events.length > 8 && (
              <p className="text-muted">
                {t('calendar.more', { count: incoming.events.length - 8 })}
              </p>
            )}
          </div>
        )}
      </Dialog>
    </div>
  );
}
