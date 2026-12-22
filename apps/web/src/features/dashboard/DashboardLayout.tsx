import { buildBossViews, buildChallengeViews, dayKey, type ChallengeData } from '@system/core';
import { ArrowDown, ArrowUp, Eye, EyeOff, LayoutDashboard } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { useActions } from '@/data/actions';
import {
  useBosses,
  useChallenges,
  useCompletions,
  useFocusSessions,
  useHabitCompletions,
  useQuests,
  useReadingSessions,
  useSettings,
  useXpLedger,
} from '@/data/queries';
import { useNow } from '@/data/use-now';
import { ProgressBar } from '@/features/goals/GoalsPage';
import { Button } from '@/ui/Button';
import { cn } from '@/ui/cn';
import { Panel, PanelTitle } from '@/ui/Panel';

export const DASHBOARD_WIDGETS = [
  'today',
  'bosses',
  'challenges',
  'campaigns',
  'goals',
  'stats',
  'recent',
] as const;
export type DashboardWidgetId = (typeof DASHBOARD_WIDGETS)[number];

/** Saved order first (unknown ids dropped), then any widget added since. */
export function orderedWidgets(saved: readonly string[]): DashboardWidgetId[] {
  const known = saved.filter((id): id is DashboardWidgetId =>
    (DASHBOARD_WIDGETS as readonly string[]).includes(id),
  );
  return [...new Set([...known, ...DASHBOARD_WIDGETS])];
}

function useWide(): boolean {
  const [wide, setWide] = useState(() => window.matchMedia('(min-width: 1024px)').matches);
  useEffect(() => {
    const query = window.matchMedia('(min-width: 1024px)');
    const update = (): void => setWide(query.matches);
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);
  return wide;
}

/** Bosses still standing, with their health. Nothing is drawn when there are none. */
export function BossesWidget() {
  const { t } = useTranslation();
  const settings = useSettings();
  const views = buildBossViews(useBosses(), useQuests(), dayKey(useNow(), settings.timeZone))
    .filter((view) => view.state === 'fighting' || view.state === 'ready')
    .slice(0, 3);
  if (views.length === 0) return null;
  return (
    <Panel className="p-4 sm:p-5" data-testid="dashboard-bosses">
      <PanelTitle
        aside={
          <Link to="/bosses" className="text-sm text-primary underline-offset-4 hover:underline">
            {t('nav.bosses')}
          </Link>
        }
      >
        {t('dashboard.widget.bosses')}
      </PanelTitle>
      <ul className="flex flex-col gap-3">
        {views.map((view) => (
          <li key={view.boss.id}>
            <p className="flex items-baseline justify-between gap-3 text-sm">
              <span className="min-w-0 break-words">{view.boss.name}</span>
              <span className="shrink-0 tabular-nums text-muted">
                {view.hp} / {view.boss.maxHp}
              </span>
            </p>
            <div
              className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-line/60"
              aria-hidden="true"
            >
              <div
                className="h-full rounded-full bg-gradient-to-r from-danger to-warn"
                style={{ width: `${view.fraction * 100}%` }}
              />
            </div>
          </li>
        ))}
      </ul>
    </Panel>
  );
}

/** Challenges that are running or waiting for their reward. */
export function ChallengesWidget() {
  const { t } = useTranslation();
  const settings = useSettings();
  const data: ChallengeData = {
    completions: useCompletions(),
    focusSessions: useFocusSessions(),
    habitCompletions: useHabitCompletions(),
    readingSessions: useReadingSessions(),
    ledger: useXpLedger(),
    timeZone: settings.timeZone,
  };
  const views = buildChallengeViews(useChallenges(), data, dayKey(useNow(), settings.timeZone))
    .filter((view) => view.state === 'active' || view.state === 'reached')
    .slice(0, 3);
  if (views.length === 0) return null;
  return (
    <Panel className="p-4 sm:p-5" data-testid="dashboard-challenges">
      <PanelTitle
        aside={
          <Link
            to="/challenges"
            className="text-sm text-primary underline-offset-4 hover:underline"
          >
            {t('nav.challenges')}
          </Link>
        }
      >
        {t('dashboard.widget.challenges')}
      </PanelTitle>
      <ul className="flex flex-col gap-3">
        {views.map((view) => (
          <li key={view.challenge.id}>
            <p className="flex items-baseline justify-between gap-3 text-sm">
              <span className="min-w-0 break-words">{view.challenge.title}</span>
              <span className="shrink-0 tabular-nums text-muted">
                {Math.min(view.progress, view.challenge.target)} / {view.challenge.target}
              </span>
            </p>
            <div className="mt-1.5">
              <ProgressBar fraction={view.fraction} label={view.challenge.title} />
            </div>
          </li>
        ))}
      </ul>
    </Panel>
  );
}

/**
 * Lays the widgets out in the saved order and lets the person change it. On wide screens
 * "today" takes the large column; on a phone everything is one column in the same order.
 */
export function DashboardLayout({ widgets }: { widgets: Record<DashboardWidgetId, ReactNode> }) {
  const { t } = useTranslation();
  const settings = useSettings();
  const actions = useActions();
  const wide = useWide();
  const [editing, setEditing] = useState(false);
  const { order: saved, hidden } = settings.appearance.dashboard;
  const order = orderedWidgets(saved);
  const visible = order.filter((id) => !hidden.includes(id));

  type Layout = typeof settings.appearance.dashboard;
  /** Derived from the stored value, so quick successive clicks never lose a change. */
  const save = (change: (current: Layout) => Layout) =>
    void actions.saveSettings((current) => ({
      appearance: { ...current.appearance, dashboard: change(current.appearance.dashboard) },
    }));
  const move = (id: DashboardWidgetId, step: -1 | 1) =>
    save((current) => {
      const next = orderedWidgets(current.order);
      const from = next.indexOf(id);
      const to = from + step;
      if (to < 0 || to >= next.length) return current;
      [next[from], next[to]] = [next[to]!, next[from]!];
      return { ...current, order: next };
    });
  const toggle = (id: DashboardWidgetId) =>
    save((current) => ({
      ...current,
      hidden: current.hidden.includes(id)
        ? current.hidden.filter((item) => item !== id)
        : [...current.hidden, id],
    }));

  const cell = (id: DashboardWidgetId) => (
    <div key={id} className="contents" data-widget={id}>
      {widgets[id]}
    </div>
  );
  const side = visible.filter((id) => id !== 'today');
  const icon =
    'inline-flex h-10 w-10 items-center justify-center rounded-lg text-muted hover:bg-fg/5 hover:text-fg disabled:opacity-35';

  return (
    <>
      {editing && (
        <Panel className="p-4 sm:p-5" data-testid="dashboard-editor">
          <PanelTitle>{t('dashboard.editor.title')}</PanelTitle>
          <p className="mb-3 text-sm text-muted">{t('dashboard.editor.hint')}</p>
          <ul className="flex flex-col divide-y divide-line/60">
            {order.map((id, index) => {
              const name = t(`dashboard.widget.${id}`);
              const isHidden = hidden.includes(id);
              return (
                <li key={id} className="flex items-center gap-1 py-1">
                  <span
                    className={cn(
                      'min-w-0 flex-1 break-words',
                      isHidden && 'text-muted line-through',
                    )}
                  >
                    {name}
                  </span>
                  <button
                    type="button"
                    className={icon}
                    disabled={index === 0}
                    aria-label={t('nav.moveUp', { name })}
                    onClick={() => move(id, -1)}
                  >
                    <ArrowUp className="h-4 w-4" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    className={icon}
                    disabled={index === order.length - 1}
                    aria-label={t('nav.moveDown', { name })}
                    onClick={() => move(id, 1)}
                  >
                    <ArrowDown className="h-4 w-4" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    className={icon}
                    aria-pressed={isHidden}
                    aria-label={t(isHidden ? 'nav.show' : 'nav.hide', { name })}
                    onClick={() => toggle(id)}
                  >
                    {isHidden ? (
                      <EyeOff className="h-4 w-4" aria-hidden="true" />
                    ) : (
                      <Eye className="h-4 w-4" aria-hidden="true" />
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
        </Panel>
      )}

      {wide && visible.includes('today') ? (
        <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
          {cell('today')}
          <div className="flex min-w-0 flex-col gap-4">{side.map(cell)}</div>
        </div>
      ) : (
        <div
          className={cn(
            'grid items-start gap-4',
            // minmax(0, …) lets long titles wrap instead of widening the page.
            wide ? 'grid-cols-[repeat(2,minmax(0,1fr))]' : 'grid-cols-[minmax(0,1fr)]',
          )}
        >
          {visible.map(cell)}
        </div>
      )}

      <div className="flex justify-end">
        <Button
          size="sm"
          variant="ghost"
          aria-pressed={editing}
          onClick={() => setEditing(!editing)}
        >
          <LayoutDashboard className="h-4 w-4" aria-hidden="true" />
          {t(editing ? 'common.done' : 'dashboard.editor.open')}
        </Button>
      </div>
    </>
  );
}
