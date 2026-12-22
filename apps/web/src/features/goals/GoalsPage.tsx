import {
  GOAL_STATUSES,
  goalProgress,
  STARTER_GOAL_COUNT,
  type Goal,
  type GoalStatus,
  type Language,
} from '@system/core';
import {
  Archive,
  Check,
  Pause,
  Pencil,
  Play,
  Plus,
  RotateCcw,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useActions } from '@/data/actions';
import { formatDay } from '@/data/format';
import { useGoals, useQuests, useSettings } from '@/data/queries';
import { useUi } from '@/data/ui-store';
import { Button } from '@/ui/Button';
import { cn } from '@/ui/cn';
import { Dialog } from '@/ui/Dialog';
import { Chip, Select } from '@/ui/Field';
import { EmptyState, PageHeader } from '@/ui/Panel';

const PRIORITY_ORDER = { critical: 0, high: 1, medium: 2, low: 3 } as const;

export function ProgressBar({ fraction, label }: { fraction: number; label: string }) {
  return (
    <div
      className="h-1.5 overflow-hidden rounded-full bg-line/60"
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(fraction * 100)}
      aria-label={label}
    >
      <div
        className="h-full rounded-full bg-gradient-to-r from-accent to-primary transition-[width] duration-500"
        style={{ width: `${Math.min(1, fraction) * 100}%` }}
      />
    </div>
  );
}

function GoalCard({ goal, onDelete }: { goal: Goal; onDelete: (goal: Goal) => void }) {
  const { t, i18n } = useTranslation();
  const actions = useActions();
  const goals = useGoals();
  const quests = useQuests();
  const settings = useSettings();
  const openGoalEditor = useUi((state) => state.openGoalEditor);
  const openQuestEditor = useUi((state) => state.openQuestEditor);

  const progress = goalProgress(goal, quests, goals);
  const parent = goals.find((item) => item.id === goal.parentId);
  const linked = quests.filter((quest) => quest.goalId === goal.id).length;
  const achieved = goal.status === 'achieved';
  const icon =
    'inline-flex h-9 w-9 items-center justify-center rounded-lg text-muted hover:bg-fg/5 hover:text-fg';

  return (
    <article
      className={cn('sys-window p-4', goal.status === 'archived' && 'opacity-60')}
      data-testid="goal-card"
      data-status={goal.status}
    >
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <h3
            className={cn(
              'break-words font-sans text-base font-medium',
              achieved && 'text-success',
            )}
          >
            {goal.title}
          </h3>
          {goal.metric && <p className="mt-0.5 break-words text-sm text-muted">{goal.metric}</p>}
        </div>
        <div className="flex shrink-0">
          <button
            type="button"
            className={icon}
            aria-label={t('goals.edit', { title: goal.title })}
            onClick={() => openGoalEditor(goal.id)}
          >
            <Pencil className="h-4 w-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            className={cn(icon, 'hover:bg-danger/10 hover:text-danger')}
            aria-label={t('goals.delete', { title: goal.title })}
            onClick={() => onDelete(goal)}
          >
            <Trash2 className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      <div className="mt-2 flex flex-wrap gap-1.5">
        <Chip tone={achieved ? 'success' : goal.status === 'active' ? 'primary' : 'neutral'}>
          {t(`goals.status.${goal.status}`)}
        </Chip>
        <Chip>{t(`goals.horizon.${goal.horizon}`)}</Chip>
        <Chip>{t(`goals.area.${goal.area}`)}</Chip>
        <Chip tone={goal.priority === 'critical' ? 'warn' : 'neutral'}>
          {t(`quest.priority.${goal.priority}`)}
        </Chip>
        {goal.deadline && (
          <Chip>{formatDay(goal.deadline, i18n.language as Language, settings.timeZone)}</Chip>
        )}
        {parent && <Chip tone="accent">{t('goals.stepToward', { title: parent.title })}</Chip>}
      </div>

      <div className="mt-3">
        <div className="mb-1 flex justify-between text-sm text-muted">
          <span>
            {progress.total > 0
              ? t('goals.progress', { done: progress.done, total: progress.total })
              : t('goals.noUnits')}
          </span>
          <span className="tabular-nums">{Math.round(progress.fraction * 100)}%</span>
        </div>
        <ProgressBar fraction={progress.fraction} label={goal.title} />
      </div>

      {goal.milestones.length > 0 && (
        <ul className="mt-3 flex flex-col gap-1">
          {goal.milestones.map((milestone) => (
            <li key={milestone.id}>
              <label className="flex min-h-8 cursor-pointer items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  className="h-4 w-4 shrink-0 accent-[var(--sys-primary)]"
                  checked={milestone.done}
                  onChange={() =>
                    void actions.updateGoal(goal.id, (current) => ({
                      milestones: current.milestones.map((item) =>
                        item.id === milestone.id ? { ...item, done: !item.done } : item,
                      ),
                    }))
                  }
                />
                <span className={cn('break-words', milestone.done && 'text-muted line-through')}>
                  {milestone.title}
                </span>
              </label>
            </li>
          ))}
        </ul>
      )}

      {goal.result && (
        <p className="mt-3 break-words rounded-lg border border-line/70 px-3 py-2 text-sm">
          {goal.result}
        </p>
      )}

      <div className="mt-3 flex flex-wrap items-center gap-2">
        {achieved ? (
          <Button size="sm" onClick={() => void actions.reopenGoal(goal.id)}>
            <RotateCcw className="h-4 w-4" aria-hidden="true" />
            {t('goals.reopen')}
          </Button>
        ) : (
          goal.status !== 'archived' && (
            <Button
              size="sm"
              variant={progress.total > 0 && progress.fraction >= 1 ? 'primary' : 'outline'}
              onClick={() => void actions.achieveGoal(goal)}
            >
              <Check className="h-4 w-4" aria-hidden="true" />
              {t('goals.achieve')}
              <span className="font-display tabular-nums">+{goal.xpReward} XP</span>
            </Button>
          )
        )}
        {!achieved && goal.status !== 'archived' && (
          <>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => openQuestEditor(undefined, { goalId: goal.id })}
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              {t('goals.newQuest')}
            </Button>
            <Button
              size="sm"
              variant="ghost"
              onClick={() =>
                void actions.setGoalStatus(goal.id, goal.status === 'paused' ? 'active' : 'paused')
              }
            >
              {goal.status === 'paused' ? (
                <Play className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Pause className="h-4 w-4" aria-hidden="true" />
              )}
              {t(goal.status === 'paused' ? 'goals.resume' : 'goals.pause')}
            </Button>
          </>
        )}
        {!achieved && (
          <Button
            size="sm"
            variant="ghost"
            onClick={() =>
              void actions.setGoalStatus(
                goal.id,
                goal.status === 'archived' ? 'active' : 'archived',
              )
            }
          >
            <Archive className="h-4 w-4" aria-hidden="true" />
            {t(goal.status === 'archived' ? 'goals.unarchive' : 'goals.archive')}
          </Button>
        )}
        {linked > 0 && (
          <span className="ml-auto text-sm text-muted">
            {t('goals.linkedQuests', { count: linked })}
          </span>
        )}
      </div>
    </article>
  );
}

export function GoalsPage() {
  const { t } = useTranslation();
  const goals = useGoals();
  const actions = useActions();
  const openGoalEditor = useUi((state) => state.openGoalEditor);
  const [scope, setScope] = useState<GoalStatus | 'current' | 'all'>('current');
  const [pendingDelete, setPendingDelete] = useState<Goal | null>(null);

  const visible = useMemo(
    () =>
      goals
        .filter((goal) =>
          scope === 'all'
            ? true
            : scope === 'current'
              ? goal.status === 'active' || goal.status === 'paused'
              : goal.status === scope,
        )
        .sort(
          (a, b) =>
            PRIORITY_ORDER[a.priority] - PRIORITY_ORDER[b.priority] ||
            a.createdAt.localeCompare(b.createdAt),
        ),
    [goals, scope],
  );

  return (
    <>
      <PageHeader
        title={t('nav.goals')}
        lead={t('goals.lead')}
        actions={
          <>
            <Button onClick={() => void actions.addStarterGoals()}>
              <Sparkles className="h-4 w-4" aria-hidden="true" />
              {t('goals.starter.open', { count: STARTER_GOAL_COUNT })}
            </Button>
            <Button variant="primary" onClick={() => openGoalEditor()}>
              <Plus className="h-5 w-5" aria-hidden="true" />
              {t('goals.new')}
            </Button>
          </>
        }
      />

      {goals.length === 0 ? (
        <EmptyState title={t('goals.empty.title')} hint={t('goals.empty.hint')} />
      ) : (
        <>
          <div className="mb-4 max-w-xs">
            <Select
              aria-label={t('goals.filter')}
              value={scope}
              onChange={(event) => setScope(event.target.value as typeof scope)}
            >
              <option value="current">{t('goals.scope.current')}</option>
              {GOAL_STATUSES.filter((status) => status === 'achieved' || status === 'archived').map(
                (status) => (
                  <option key={status} value={status}>
                    {t(`goals.status.${status}`)}
                  </option>
                ),
              )}
              <option value="all">{t('quests.scope.all')}</option>
            </Select>
          </div>
          {visible.length === 0 ? (
            <EmptyState title={t('quests.noMatches.title')} />
          ) : (
            <ul className="grid items-start gap-3 lg:grid-cols-2" data-testid="goal-list">
              {visible.map((goal) => (
                <li key={goal.id}>
                  <GoalCard goal={goal} onDelete={setPendingDelete} />
                </li>
              ))}
            </ul>
          )}
        </>
      )}

      <Dialog
        open={pendingDelete !== null}
        onOpenChange={(open) => !open && setPendingDelete(null)}
        title={t('goals.deleteConfirm.title')}
        description={t('goals.deleteConfirm.body')}
        size="sm"
        footer={
          <>
            <Button variant="ghost" onClick={() => setPendingDelete(null)}>
              {t('common.cancel')}
            </Button>
            <Button
              variant="danger"
              onClick={() => {
                if (pendingDelete) void actions.deleteGoal(pendingDelete);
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
