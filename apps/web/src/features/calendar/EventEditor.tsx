import {
  calendarEventInputSchema,
  dayKey,
  dayLoad,
  EVENT_CATEGORIES,
  findConflicts,
  occurrencesInRange,
  type CalendarEvent,
  type CalendarEventInput,
  type Language,
} from '@system/core';
import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { useActions } from '@/data/actions';
import { useCalendarEvents, useQuests, useSettings } from '@/data/queries';
import { useUi, type EventPreset } from '@/data/ui-store';
import { weekdayNames } from '@/features/habits/HabitEditor';
import { Button } from '@/ui/Button';
import { cn } from '@/ui/cn';
import { Dialog } from '@/ui/Dialog';
import { Field, Input, Select, Textarea } from '@/ui/Field';
import { timeRange } from './calendar-view';

function EventForm({
  event,
  occurrenceDate,
  preset,
  onDone,
}: {
  event: CalendarEvent | undefined;
  occurrenceDate: string | null;
  preset: EventPreset;
  onDone: () => void;
}) {
  const { t, i18n } = useTranslation();
  const actions = useActions();
  const settings = useSettings();
  const events = useCalendarEvents();
  const quests = useQuests().filter(
    (quest) => quest.status !== 'completed' || quest.id === event?.questId,
  );
  const names = weekdayNames(i18n.language as Language);
  const today = dayKey(new Date(), settings.timeZone);

  const [title, setTitle] = useState(event?.title ?? preset.title ?? '');
  const [category, setCategory] = useState(event?.category ?? (preset.questId ? 'study' : 'other'));
  const [date, setDate] = useState(event?.date ?? preset.date ?? today);
  const [allDay, setAllDay] = useState(event?.allDay ?? false);
  const [startTime, setStartTime] = useState(event?.startTime ?? preset.startTime ?? '18:00');
  const [endTime, setEndTime] = useState(event?.endTime ?? preset.endTime ?? '19:00');
  const [repeat, setRepeat] = useState(event?.repeat ?? 'none');
  const [days, setDays] = useState<number[]>(event?.days ?? []);
  const [until, setUntil] = useState(event?.until ?? '');
  const [questId, setQuestId] = useState(event?.questId ?? preset.questId ?? '');
  const [notes, setNotes] = useState(event?.notes ?? '');
  const [error, setError] = useState<string | null>(null);

  const input: CalendarEventInput = {
    title,
    notes,
    category,
    date,
    allDay,
    startTime: allDay ? null : startTime,
    endTime: allDay ? null : endTime,
    repeat,
    days,
    until: repeat === 'none' || !until ? null : until,
    questId: questId || null,
  };
  const valid = calendarEventInputSchema.safeParse(input);
  const conflicts = valid.success ? findConflicts(events, valid.data, event?.id ?? null) : [];
  // How much of the day stays free if this event is saved.
  const load =
    valid.success && !allDay
      ? dayLoad([
          ...occurrencesInRange(
            events.filter((item) => item.id !== event?.id),
            date,
            date,
          ),
          {
            event: { ...valid.data, id: 'draft', skipDates: [], createdAt: '', updatedAt: '' },
            date,
            start: Number(startTime.slice(0, 2)) * 60 + Number(startTime.slice(3)),
            end: Number(endTime.slice(0, 2)) * 60 + Number(endTime.slice(3)),
          },
        ])
      : null;

  const submit = async (submitEvent: FormEvent) => {
    submitEvent.preventDefault();
    if (!title.trim()) return setError(t('calendar.form.titleRequired'));
    if (!valid.success) return setError(t('calendar.form.timesInvalid'));
    const saved = event
      ? await actions.updateEvent(event.id, valid.data)
      : await actions.createEvent(valid.data);
    if (saved) onDone();
  };

  return (
    <form id="event-form" onSubmit={(e) => void submit(e)} noValidate className="grid gap-4">
      <Field label={t('calendar.form.title')} htmlFor="event-title" error={error ?? undefined}>
        <Input
          id="event-title"
          autoFocus
          autoComplete="off"
          maxLength={120}
          value={title}
          onChange={(e) => {
            setTitle(e.target.value);
            setError(null);
          }}
        />
      </Field>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t('calendar.form.date')} htmlFor="event-date">
          <Input
            id="event-date"
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
          />
        </Field>
        <Field label={t('calendar.form.category')} htmlFor="event-category">
          <Select
            id="event-category"
            value={category}
            onChange={(e) => setCategory(e.target.value as typeof category)}
          >
            {EVENT_CATEGORIES.map((id) => (
              <option key={id} value={id}>
                {t(`calendar.category.${id}`)}
              </option>
            ))}
          </Select>
        </Field>
      </div>

      <label className="flex min-h-11 cursor-pointer items-center gap-3">
        <input
          type="checkbox"
          className="h-5 w-5 accent-[var(--sys-primary)]"
          checked={allDay}
          onChange={(e) => setAllDay(e.target.checked)}
        />
        {t('calendar.form.allDay')}
      </label>

      {!allDay && (
        <div className="grid grid-cols-2 gap-4">
          <Field label={t('calendar.form.start')} htmlFor="event-start">
            <Input
              id="event-start"
              type="time"
              value={startTime}
              onChange={(e) => {
                setStartTime(e.target.value);
                setError(null);
              }}
            />
          </Field>
          <Field label={t('calendar.form.end')} htmlFor="event-end">
            <Input
              id="event-end"
              type="time"
              value={endTime}
              onChange={(e) => {
                setEndTime(e.target.value);
                setError(null);
              }}
            />
          </Field>
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t('calendar.form.repeat')} htmlFor="event-repeat">
          <Select
            id="event-repeat"
            value={repeat}
            onChange={(e) => setRepeat(e.target.value as typeof repeat)}
          >
            <option value="none">{t('calendar.repeat.none')}</option>
            <option value="daily">{t('calendar.repeat.daily')}</option>
            <option value="weekly">{t('calendar.repeat.weekly')}</option>
          </Select>
        </Field>
        {repeat !== 'none' && (
          <Field
            label={t('calendar.form.until')}
            htmlFor="event-until"
            hint={t('calendar.form.untilHint')}
          >
            <Input
              id="event-until"
              type="date"
              min={date}
              value={until}
              onChange={(e) => setUntil(e.target.value)}
            />
          </Field>
        )}
      </div>

      {repeat === 'weekly' && (
        <div className="flex flex-wrap gap-1.5" role="group" aria-label={t('habits.form.days')}>
          {names.map((name, index) => {
            const day = index + 1;
            const on = days.includes(day);
            return (
              <button
                key={day}
                type="button"
                aria-pressed={on}
                className={cn(
                  'h-11 min-w-11 rounded-lg border px-2 text-sm capitalize',
                  on ? 'border-primary bg-primary/15 text-primary' : 'border-line text-muted',
                )}
                onClick={() =>
                  setDays((current) => (on ? current.filter((d) => d !== day) : [...current, day]))
                }
              >
                {name}
              </button>
            );
          })}
        </div>
      )}

      {quests.length > 0 && (
        <Field
          label={t('calendar.form.quest')}
          htmlFor="event-quest"
          hint={t('calendar.form.questHint')}
        >
          <Select
            id="event-quest"
            value={questId}
            onChange={(e) => {
              setQuestId(e.target.value);
              const quest = quests.find((item) => item.id === e.target.value);
              if (quest && !title.trim()) setTitle(quest.title);
            }}
          >
            <option value="">{t('common.none')}</option>
            {quests.map((quest) => (
              <option key={quest.id} value={quest.id}>
                {quest.title}
              </option>
            ))}
          </Select>
        </Field>
      )}

      <Field label={t('quests.form.notes')} htmlFor="event-notes">
        <Textarea
          id="event-notes"
          rows={2}
          maxLength={2000}
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
        />
      </Field>

      {conflicts.length > 0 && (
        <p
          className="rounded-lg border border-warn/50 bg-warn/10 px-3 py-2 text-sm"
          data-testid="event-conflicts"
        >
          {t('calendar.form.conflicts')}{' '}
          {conflicts
            .slice(0, 3)
            .map((item) => `${item.event.title} (${timeRange(item)})`)
            .join(', ')}
        </p>
      )}
      {load && load.freeMinutes < 60 && category !== 'rest' && (
        <p
          className="rounded-lg border border-line px-3 py-2 text-sm text-muted"
          data-testid="event-rest-hint"
        >
          {t('calendar.form.restHint')}
        </p>
      )}

      {event && (
        <div className="flex flex-wrap gap-2 border-t border-line pt-4">
          {event.repeat !== 'none' && occurrenceDate && (
            <Button
              size="sm"
              onClick={() => {
                onDone();
                void actions.deleteEvent(event, occurrenceDate);
              }}
            >
              {t('calendar.deleteOne')}
            </Button>
          )}
          <Button
            size="sm"
            variant="danger"
            onClick={() => {
              onDone();
              void actions.deleteEvent(event);
            }}
          >
            {t(event.repeat === 'none' ? 'calendar.delete' : 'calendar.deleteAll')}
          </Button>
        </div>
      )}
    </form>
  );
}

export function EventEditor() {
  const { t } = useTranslation();
  const editor = useUi((state) => state.eventEditor);
  const close = useUi((state) => state.closeEventEditor);
  const event = useCalendarEvents().find((item) => item.id === editor?.eventId);

  return (
    <Dialog
      open={editor !== null}
      onOpenChange={(open) => !open && close()}
      title={t(event ? 'calendar.editTitle' : 'calendar.new')}
      footer={
        <>
          <Button variant="ghost" onClick={close}>
            {t('common.cancel')}
          </Button>
          <Button variant="primary" type="submit" form="event-form">
            {t(event ? 'common.save' : 'calendar.create')}
          </Button>
        </>
      }
    >
      {editor && (
        <EventForm
          key={editor.eventId ?? 'new'}
          event={event}
          occurrenceDate={editor.date}
          preset={editor.preset}
          onDone={close}
        />
      )}
    </Dialog>
  );
}
