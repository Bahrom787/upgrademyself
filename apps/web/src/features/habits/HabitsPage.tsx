import { dayKey, type Habit, type HabitView, type Language } from '@system/core';
import { Archive, Check, Pause, Pencil, Play, Plus, Sparkles, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useActions } from '@/data/actions';
import { useHabitViews, useSettings } from '@/data/queries';
import { useUi } from '@/data/ui-store';
import { useNow } from '@/data/use-now';
import { Button } from '@/ui/Button';
import { cn } from '@/ui/cn';
import { Dialog } from '@/ui/Dialog';
import { Chip } from '@/ui/Field';
import { EmptyState, PageHeader } from '@/ui/Panel';
import { StarterHabitsDialog, weekdayNames } from './HabitEditor';

const HISTORY_DAYS = 35;

/** Round "done today" button shared by the habits page and the dashboard. */
export function HabitCheck({ view }: { view: HabitView }) {
  const { t } = useTranslation();
  const actions = useActions();
  const done = view.today !== undefined;
  return (
    <button
      type="button"
      aria-pressed={done}
      aria-label={t(done ? 'habits.undo' : 'habits.complete', { title: view.habit.title })}
      title={t(done ? 'habits.undoShort' : 'habits.completeShort')}
      className={cn(
        'flex h-11 w-11 shrink-0 items-center justify-center rounded-full border-2 transition-colors',
        done
          ? view.today?.partial
            ? 'border-warn bg-warn/15 text-warn'
            : 'border-success bg-success/15 text-success'
          : 'border-line text-line hover:border-primary hover:text-primary',
      )}
      onClick={() =>
        done && view.today
          ? void actions.undoHabit(view.today.id)
          : void actions.completeHabit(view.habit)
      }
    >
      <Check className="h-5 w-5" aria-hidden="true" />
    </button>
  );
}

function HabitCard({
  view,
  now,
  onDelete,
}: {
  view: HabitView;
  now: Date;
  onDelete: (habit: Habit) => void;
}) {
  const { t, i18n } = useTranslation();
  const actions = useActions();
  const settings = useSettings();
  const openHabitEditor = useUi((state) => state.openHabitEditor);
  const { habit } = view;
  const names = weekdayNames(i18n.language as Language);
  const icon =
    'inline-flex h-9 w-9 items-center justify-center rounded-lg text-muted hover:bg-fg/5 hover:text-fg';

  const cells = Array.from({ length: HISTORY_DAYS }, (_, index) => {
    const key = dayKey(
      new Date(now.getTime() - (HISTORY_DAYS - 1 - index) * 86_400_000),
      settings.timeZone,
    );
    return { key, state: view.recent.get(key) };
  });

  return (
    <article
      className={cn(
        'sys-window grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 p-4',
        habit.status !== 'active' && 'opacity-60',
      )}
      data-testid="habit-card"
      data-done={view.today !== undefined}
    >
      <HabitCheck view={view} />
      <div className="min-w-0 flex-1">
        <div className="flex items-start gap-2">
          <h3 className="min-w-0 flex-1 break-words font-sans text-base font-medium">
            {habit.title}
          </h3>
          <div className="flex shrink-0">
            <button
              type="button"
              className={icon}
              aria-label={t('habits.edit', { title: habit.title })}
              onClick={() => openHabitEditor(habit.id)}
            >
              <Pencil className="h-4 w-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              className={cn(icon, 'hover:bg-danger/10 hover:text-danger')}
              aria-label={t('habits.delete', { title: habit.title })}
              onClick={() => onDelete(habit)}
            >
              <Trash2 className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
          <Chip tone="primary" className="font-display font-semibold tabular-nums">
            +{habit.xpReward} XP
          </Chip>
          <Chip>
            {habit.weeklyTarget
              ? t('habits.timesPerWeek', { count: habit.weeklyTarget })
              : habit.days.length === 7
                ? t('habits.everyDay')
                : habit.days.map((day) => names[day - 1]).join(', ')}
          </Chip>
          {habit.status !== 'active' && <Chip>{t(`habits.status.${habit.status}`)}</Chip>}
          <span className="text-sm tabular-nums text-muted">
            {t('habits.week', { done: view.doneThisWeek, goal: view.weeklyGoal })} ·{' '}
            {t('habits.total', { count: view.total })}
          </span>
        </div>
      </div>
      <div
        className="col-span-2 mt-3 grid w-full max-w-md grid-cols-[repeat(35,minmax(0,1fr))] gap-0.5 sm:gap-1"
        role="img"
        aria-label={t('habits.historyLabel', { count: view.recent.size, days: HISTORY_DAYS })}
      >
        {cells.map((cell) => (
          <span
            key={cell.key}
            title={cell.key}
            className={cn(
              'h-3 rounded-sm',
              cell.state === true ? 'bg-success' : cell.state === false ? 'bg-warn' : 'bg-line/60',
            )}
          />
        ))}
      </div>

      <div className="col-span-2 mt-2 flex flex-wrap gap-1">
        {habit.status === 'active' && !view.today && (
          <Button
            size="sm"
            variant="ghost"
            className="-ml-2"
            onClick={() => void actions.completeHabit(habit, true)}
          >
            {t('habits.partial')}
          </Button>
        )}
        {habit.status !== 'archived' && (
          <Button
            size="sm"
            variant="ghost"
            onClick={() =>
              void actions.updateHabit(habit.id, {
                status: habit.status === 'paused' ? 'active' : 'paused',
              })
            }
          >
            {habit.status === 'paused' ? (
              <Play className="h-4 w-4" aria-hidden="true" />
            ) : (
              <Pause className="h-4 w-4" aria-hidden="true" />
            )}
            {t(habit.status === 'paused' ? 'goals.resume' : 'goals.pause')}
          </Button>
        )}
        <Button
          size="sm"
          variant="ghost"
          onClick={() =>
            void actions.updateHabit(habit.id, {
              status: habit.status === 'archived' ? 'active' : 'archived',
            })
          }
        >
          <Archive className="h-4 w-4" aria-hidden="true" />
          {t(habit.status === 'archived' ? 'goals.unarchive' : 'goals.archive')}
        </Button>
      </div>
    </article>
  );
}

export function HabitsPage() {
  const { t } = useTranslation();
  const now = useNow();
  const views = useHabitViews(now);
  const actions = useActions();
  const openHabitEditor = useUi((state) => state.openHabitEditor);
  const [starterOpen, setStarterOpen] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<Habit | null>(null);

  const order = { active: 0, paused: 1, archived: 2 } as const;
  const sorted = [...views].sort((a, b) => order[a.habit.status] - order[b.habit.status]);

  return (
    <>
      <PageHeader
        title={t('nav.habits')}
        lead={t('habits.lead')}
        actions={
          <>
            <Button onClick={() => setStarterOpen(true)}>
              <Sparkles className="h-4 w-4" aria-hidden="true" />
              {t('habits.starter.open')}
            </Button>
            <Button variant="primary" onClick={() => openHabitEditor()}>
              <Plus className="h-5 w-5" aria-hidden="true" />
              {t('habits.new')}
            </Button>
          </>
        }
      />

      {views.length === 0 ? (
        <EmptyState title={t('habits.empty.title')} hint={t('habits.empty.hint')} />
      ) : (
        <ul className="grid items-start gap-3 xl:grid-cols-2" data-testid="habit-list">
          {sorted.map((view) => (
            <li key={view.habit.id}>
              <HabitCard view={view} now={now} onDelete={setPendingDelete} />
            </li>
          ))}
        </ul>
      )}

      <StarterHabitsDialog open={starterOpen} onClose={() => setStarterOpen(false)} />
      <Dialog
        open={pendingDelete !== null}
        onOpenChange={(open) => !open && setPendingDelete(null)}
        title={t('habits.deleteConfirm.title')}
        description={t('habits.deleteConfirm.body')}
        size="sm"
        footer={
          <>
            <Button variant="ghost" onClick={() => setPendingDelete(null)}>
              {t('common.cancel')}
            </Button>
            <Button
              variant="danger"
              onClick={() => {
                if (pendingDelete) void actions.deleteHabit(pendingDelete);
                setPendingDelete(null);
              }}
            >
              {t('common.delete')}
            </Button>
          </>
        }
      >
        <p className="break-words font-medium">{pendingDelete?.title}</p>
      </Dialog>
    </>
  );
}
