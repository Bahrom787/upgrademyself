import {
  OPT_IN_HABITS,
  STARTER_HABITS,
  type Habit,
  type HabitInput,
  type Language,
  type StarterHabitId,
} from '@system/core';
import { X } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { useActions } from '@/data/actions';
import { useGoals, useHabits, useSkills } from '@/data/queries';
import { useUi } from '@/data/ui-store';
import { Button } from '@/ui/Button';
import { cn } from '@/ui/cn';
import { Dialog } from '@/ui/Dialog';
import { Field, Input, Select, Textarea } from '@/ui/Field';

const LOCALES: Record<Language, string> = { ru: 'ru-RU', en: 'en-GB', uz: 'uz-Latn-UZ' };

/** Short weekday names, Monday first. */
export function weekdayNames(language: Language): string[] {
  const format = new Intl.DateTimeFormat(LOCALES[language], { weekday: 'short', timeZone: 'UTC' });
  // 2024-01-01 was a Monday.
  return Array.from({ length: 7 }, (_, index) =>
    format.format(new Date(Date.UTC(2024, 0, 1 + index))),
  );
}

function HabitForm({ habit, onDone }: { habit: Habit | undefined; onDone: () => void }) {
  const { t, i18n } = useTranslation();
  const actions = useActions();
  const skills = useSkills();
  const goals = useGoals().filter((goal) => goal.status !== 'archived');
  const names = weekdayNames(i18n.language as Language);

  const [title, setTitle] = useState(habit?.title ?? '');
  const [notes, setNotes] = useState(habit?.notes ?? '');
  const [flexible, setFlexible] = useState(habit?.weeklyTarget != null);
  const [days, setDays] = useState<number[]>(habit?.days ?? [1, 2, 3, 4, 5, 6, 7]);
  const [weeklyTarget, setWeeklyTarget] = useState(String(habit?.weeklyTarget ?? 3));
  const [xpReward, setXpReward] = useState(String(habit?.xpReward ?? 15));
  const [skillIds, setSkillIds] = useState<string[]>(habit?.skillIds ?? []);
  const [goalId, setGoalId] = useState(habit?.goalId ?? '');
  const [error, setError] = useState<string | null>(null);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const xp = Number.parseInt(xpReward, 10);
    if (!title.trim()) return setError(t('habits.form.titleRequired'));
    if (!flexible && days.length === 0) return setError(t('habits.form.daysRequired'));
    if (!(xp >= 0 && xp <= 200)) return setError(t('habits.form.xpInvalid'));
    const input: HabitInput = {
      title,
      notes,
      days: days.length > 0 ? days : [1, 2, 3, 4, 5, 6, 7],
      weeklyTarget: flexible ? Number.parseInt(weeklyTarget, 10) : null,
      xpReward: xp,
      skillIds,
      goalId: goalId || null,
    };
    const saved = habit
      ? await actions.updateHabit(habit.id, input)
      : await actions.createHabit(input);
    if (saved) onDone();
  };

  return (
    <form
      id="habit-form"
      onSubmit={(event) => void submit(event)}
      noValidate
      className="grid gap-4"
    >
      <Field label={t('habits.form.title')} htmlFor="habit-title" error={error ?? undefined}>
        <Input
          id="habit-title"
          autoFocus
          autoComplete="off"
          maxLength={120}
          value={title}
          onChange={(event) => {
            setTitle(event.target.value);
            setError(null);
          }}
        />
      </Field>

      <fieldset>
        <legend className="mb-1.5 text-sm text-muted">{t('habits.form.schedule')}</legend>
        <div className="mb-3 flex rounded-[calc(var(--sys-radius)*0.7)] border border-line p-0.5">
          {[false, true].map((value) => (
            <button
              key={String(value)}
              type="button"
              aria-pressed={flexible === value}
              className={cn(
                'h-10 flex-1 rounded-[calc(var(--sys-radius)*0.5)] px-3 text-sm',
                flexible === value ? 'bg-primary/15 text-primary' : 'text-muted hover:text-fg',
              )}
              onClick={() => setFlexible(value)}
            >
              {t(value ? 'habits.form.flexible' : 'habits.form.fixed')}
            </button>
          ))}
        </div>
        {flexible ? (
          <Field label={t('habits.form.weeklyTarget')} htmlFor="habit-target">
            <Select
              id="habit-target"
              value={weeklyTarget}
              onChange={(event) => setWeeklyTarget(event.target.value)}
            >
              {[1, 2, 3, 4, 5, 6, 7].map((count) => (
                <option key={count} value={count}>
                  {count}
                </option>
              ))}
            </Select>
          </Field>
        ) : (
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
                  onClick={() => {
                    setError(null);
                    setDays((current) =>
                      on ? current.filter((item) => item !== day) : [...current, day],
                    );
                  }}
                >
                  {name}
                </button>
              );
            })}
          </div>
        )}
      </fieldset>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t('habits.form.xp')} htmlFor="habit-xp" hint={t('habits.form.xpHint')}>
          <Input
            id="habit-xp"
            type="number"
            inputMode="numeric"
            min={0}
            max={200}
            value={xpReward}
            onChange={(event) => setXpReward(event.target.value)}
          />
        </Field>
        {goals.length > 0 && (
          <Field label={t('quests.form.goal')} htmlFor="habit-goal">
            <Select
              id="habit-goal"
              value={goalId}
              onChange={(event) => setGoalId(event.target.value)}
            >
              <option value="">{t('common.none')}</option>
              {goals.map((goal) => (
                <option key={goal.id} value={goal.id}>
                  {goal.title}
                </option>
              ))}
            </Select>
          </Field>
        )}
      </div>

      {skills.length > 0 && (
        <Field label={t('quests.form.skills')} htmlFor="habit-skills">
          {skillIds.length > 0 && (
            <ul className="flex flex-wrap gap-1.5">
              {skillIds.map((id) => {
                const skill = skills.find((item) => item.id === id);
                if (!skill) return null;
                return (
                  <li
                    key={id}
                    className="inline-flex items-center gap-1 rounded-full border border-accent/50 py-0.5 pl-3 pr-1 text-sm"
                  >
                    {skill.name}
                    <button
                      type="button"
                      className="inline-flex h-7 w-7 items-center justify-center rounded-full text-muted hover:text-fg"
                      aria-label={t('quests.form.removeSkill', { name: skill.name })}
                      onClick={() =>
                        setSkillIds((current) => current.filter((item) => item !== id))
                      }
                    >
                      <X className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
          <Select
            id="habit-skills"
            value=""
            disabled={skillIds.length >= 8}
            onChange={(event) => {
              if (event.target.value) setSkillIds((current) => [...current, event.target.value]);
            }}
          >
            <option value="">{t('quests.form.addSkill')}</option>
            {skills
              .filter((skill) => !skillIds.includes(skill.id))
              .sort((a, b) => a.name.localeCompare(b.name))
              .map((skill) => (
                <option key={skill.id} value={skill.id}>
                  {skill.name}
                </option>
              ))}
          </Select>
        </Field>
      )}

      <Field label={t('quests.form.notes')} htmlFor="habit-notes">
        <Textarea
          id="habit-notes"
          rows={2}
          maxLength={1000}
          value={notes}
          onChange={(event) => setNotes(event.target.value)}
        />
      </Field>
    </form>
  );
}

export function HabitEditor() {
  const { t } = useTranslation();
  const editor = useUi((state) => state.habitEditor);
  const close = useUi((state) => state.closeHabitEditor);
  const habit = useHabits().find((item) => item.id === editor?.habitId);

  return (
    <Dialog
      open={editor !== null}
      onOpenChange={(open) => !open && close()}
      title={t(habit ? 'habits.editTitle' : 'habits.new')}
      footer={
        <>
          <Button variant="ghost" onClick={close}>
            {t('common.cancel')}
          </Button>
          <Button variant="primary" type="submit" form="habit-form">
            {t(habit ? 'common.save' : 'habits.create')}
          </Button>
        </>
      }
    >
      {editor && <HabitForm key={editor.habitId ?? 'new'} habit={habit} onDone={close} />}
    </Dialog>
  );
}

/** Example habits from the specification. Personal ones are never pre-selected. */
export function StarterHabitsDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useTranslation();
  const actions = useActions();
  const existing = new Set(useHabits().map((habit) => habit.title));
  const [selected, setSelected] = useState<StarterHabitId[]>(
    STARTER_HABITS.filter((id) => !OPT_IN_HABITS.includes(id)),
  );

  const add = async () => {
    onClose();
    for (const id of STARTER_HABITS) {
      const title = t(`habits.starter.items.${id}`);
      if (!selected.includes(id) || existing.has(title)) continue;
      await actions.createHabit({
        title,
        notes: '',
        days: [1, 2, 3, 4, 5, 6, 7],
        weeklyTarget: null,
        xpReward: id === 'rest' || id === 'sleep' ? 10 : 15,
        skillIds: [],
        goalId: null,
      });
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => !next && onClose()}
      title={t('habits.starter.title')}
      description={t('habits.starter.body')}
      size="sm"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button variant="primary" disabled={selected.length === 0} onClick={() => void add()}>
            {t('habits.starter.action')}
          </Button>
        </>
      }
    >
      <ul className="flex flex-col">
        {STARTER_HABITS.map((id) => (
          <li key={id}>
            <label className="flex min-h-11 cursor-pointer items-center gap-3">
              <input
                type="checkbox"
                className="h-5 w-5 shrink-0 accent-[var(--sys-primary)]"
                checked={selected.includes(id)}
                onChange={(event) =>
                  setSelected((current) =>
                    event.target.checked ? [...current, id] : current.filter((item) => item !== id),
                  )
                }
              />
              <span>{t(`habits.starter.items.${id}`)}</span>
            </label>
          </li>
        ))}
      </ul>
    </Dialog>
  );
}
