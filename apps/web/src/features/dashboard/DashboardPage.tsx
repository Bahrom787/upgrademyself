import {
  campaignProgress,
  dayKey,
  goalProgress,
  occurrencesInRange,
  weekKey,
  type Language,
} from '@system/core';
import { ArrowRight, Coins, HeartPulse, Plus, Timer, Zap } from 'lucide-react';
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { formatDateTime, formatNumber } from '@/data/format';
import {
  useActiveCompletions,
  useCampaigns,
  useClasses,
  useCompletions,
  useCalendarEvents,
  useCosmetics,
  useGoals,
  useHabitViews,
  usePlayer,
  useQuests,
  useRecovering,
  useSettings,
  useXpLedger,
} from '@/data/queries';
import { useUi } from '@/data/ui-store';
import { useNow } from '@/data/use-now';
import { CATEGORY_COLOR, timeRange } from '@/features/calendar/calendar-view';
import { ProgressBar } from '@/features/goals/GoalsPage';
import { HabitCheck } from '@/features/habits/HabitsPage';
import { QuestCard } from '@/features/quests/QuestCard';
import { compareQuests } from '@/features/quests/quest-view';
import { Button } from '@/ui/Button';
import { cn } from '@/ui/cn';
import { SigilFrame } from '@/ui/Cosmetics';
import { EmptyState, Panel, PanelTitle } from '@/ui/Panel';
import { Avatar, LevelSigil, RankBadge } from '@/ui/Sigils';
import { XpBar } from '@/ui/XpBar';

const UPCOMING_LIMIT = 4;
const PRIORITY_RANK = { critical: 0, high: 1, medium: 2, low: 3 } as const;

export function DashboardPage() {
  const { t, i18n } = useTranslation();
  const language = i18n.language as Language;
  const player = usePlayer();
  const settings = useSettings();
  const classes = useClasses();
  const quests = useQuests();
  const completions = useCompletions();
  const ledger = useXpLedger();
  const now = useNow();
  const activeCompletions = useActiveCompletions(now);
  const recovering = useRecovering(now);
  const cosmetics = useCosmetics();
  const events = useCalendarEvents();
  const todayKey = dayKey(now, settings.timeZone);
  const schedule = occurrencesInRange(events, todayKey, todayKey);
  const habitsToday = useHabitViews(now).filter((view) => view.dueToday);
  const openQuestEditor = useUi((state) => state.openQuestEditor);
  const campaigns = useCampaigns().filter((campaign) => campaign.status === 'active');
  const allGoals = useGoals();
  const mainGoals = allGoals
    .filter((goal) => goal.status === 'active' && !goal.parentId)
    .sort((a, b) => PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority])
    .slice(0, 4);

  const { character, progress, rank, nextRank } = player;
  const primaryClass = classes.find((item) => item.id === character.primaryClassId);
  const today = dayKey(now, settings.timeZone);

  const todayQuests = useMemo(() => {
    const doneIds = new Set(activeCompletions.keys());
    return quests
      .filter((quest) => {
        if (['draft', 'archived', 'paused', 'postponed'].includes(quest.status)) return false;
        if (quest.recurrence !== 'none') return true;
        if (quest.status === 'completed') {
          return (
            quest.completedAt !== null &&
            dayKey(new Date(quest.completedAt), settings.timeZone) === today
          );
        }
        if (quest.status === 'in_progress') return true;
        return (
          quest.deadline !== null && dayKey(new Date(quest.deadline), settings.timeZone) <= today
        );
      })
      .sort(compareQuests(doneIds));
  }, [quests, activeCompletions, settings.timeZone, today]);

  /** Open quests that are not tied to today: shown below, a few at a time. */
  const upcoming = useMemo(() => {
    const shown = new Set(todayQuests.map((quest) => quest.id));
    return quests
      .filter((quest) => quest.status === 'available' && !shown.has(quest.id))
      .sort(compareQuests(new Set()));
  }, [quests, todayQuests]);
  const hiddenUpcoming = Math.max(0, upcoming.length - UPCOMING_LIMIT);

  const stats = useMemo(() => {
    const counted = completions.filter((item) => item.undoneAt === null);
    const week = weekKey(now, settings.timeZone);
    return {
      today: counted.filter(
        (item) => dayKey(new Date(item.completedAt), settings.timeZone) === today,
      ).length,
      week: counted.filter(
        (item) => weekKey(new Date(item.completedAt), settings.timeZone) === week,
      ).length,
      total: counted.length,
    };
  }, [completions, now, settings.timeZone, today]);

  return (
    <div className="flex flex-col gap-4">
      <Panel marked className="p-5 sm:p-6" aria-label={t('nav.profile')}>
        <div className="flex flex-col items-center gap-5 sm:flex-row sm:items-center sm:gap-7">
          <SigilFrame frame={cosmetics.frame}>
            <LevelSigil
              level={progress.level}
              fraction={progress.fraction}
              rankId={rank.id}
              label={t('player.levelFull', { level: progress.level })}
            />
          </SigilFrame>
          <div className="w-full min-w-0 flex-1">
            <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-2 sm:justify-start">
              <Avatar avatarId={character.avatarId} size={40} />
              <h1 className="min-w-0 break-words text-2xl sm:text-3xl" data-testid="player-name">
                {character.name || t('player.unnamed')}
              </h1>
              <RankBadge rankId={rank.id} />
            </div>
            <p className="mt-2 text-center text-muted sm:text-left">
              {[
                cosmetics.title?.name,
                character.title,
                primaryClass?.name,
                t('player.levelFull', { level: progress.level }),
              ]
                .filter(Boolean)
                .join(' · ')}
            </p>
            <div className="mt-4">
              <XpBar progress={progress} />
            </div>
            <div className="mt-3 flex flex-wrap items-center justify-center gap-x-5 gap-y-1 text-sm sm:justify-start">
              <span className="inline-flex items-center gap-1.5">
                <Coins className="h-4 w-4 text-warn" aria-hidden="true" />
                <span className="tabular-nums" data-testid="credits">
                  {formatNumber(character.credits, language)}
                </span>
                <span className="text-muted">System Credits</span>
              </span>
              <Link
                to="/upgrades"
                className="inline-flex items-center gap-1.5 rounded-md underline-offset-4 hover:underline"
                data-testid="skill-points-link"
              >
                <Zap className="h-4 w-4 text-accent" aria-hidden="true" />
                <span className="text-muted">{t('player.skillPoints')}</span>
                <span className="tabular-nums">{player.skillPoints.available}</span>
              </Link>
              {nextRank && (
                <span className="text-muted">
                  {t('player.nextRank', { rank: nextRank.id, level: nextRank.minLevel })}
                </span>
              )}
            </div>
          </div>
        </div>
      </Panel>

      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
        <Panel className="p-4 sm:p-5">
          <PanelTitle
            aside={
              <span className="flex min-w-0 flex-wrap items-center justify-end gap-1">
                <Link
                  to="/recovery"
                  className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-muted hover:bg-fg/5 hover:text-fg"
                  aria-label={t('nav.recovery')}
                  title={t('nav.recovery')}
                >
                  <HeartPulse className="h-4 w-4" aria-hidden="true" />
                </Link>
                <Link
                  to="/focus"
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg px-2 text-sm text-muted hover:bg-fg/5 hover:text-fg"
                >
                  <Timer className="h-4 w-4" aria-hidden="true" />
                  <span className="max-sm:sr-only">{t('nav.focus')}</span>
                </Link>
                <Button variant="primary" size="sm" onClick={() => openQuestEditor()}>
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  {t('quests.new')}
                </Button>
              </span>
            }
          >
            {t('dashboard.today')}
          </PanelTitle>
          {recovering ? (
            <p
              className="rounded-lg border border-success/40 bg-success/10 px-3 py-3 text-sm"
              data-testid="dashboard-rest"
            >
              {t('recovery.dashboard')}
            </p>
          ) : (
            <>
              {schedule.length > 0 && (
                <Link
                  to="/calendar"
                  className="mb-4 flex flex-wrap gap-1.5 rounded-lg border border-line/70 p-2 text-sm hover:border-primary/60"
                  data-testid="today-schedule"
                  aria-label={t('calendar.todayLink')}
                >
                  {schedule.map((item) => (
                    <span
                      key={item.event.id}
                      className="inline-flex max-w-full items-center gap-1.5 rounded-md border-l-[3px] px-2 py-0.5"
                      style={{ borderColor: CATEGORY_COLOR[item.event.category] }}
                    >
                      <span className="shrink-0 tabular-nums text-muted">
                        {item.event.allDay ? t('calendar.allDay') : timeRange(item)}
                      </span>
                      <span className="truncate">{item.event.title}</span>
                    </span>
                  ))}
                </Link>
              )}
              {habitsToday.length > 0 && (
                <ul className="mb-4 grid gap-2 sm:grid-cols-2" data-testid="today-habits">
                  {habitsToday.map((view) => (
                    <li key={view.habit.id} className="sys-window flex items-center gap-3 p-2 pr-3">
                      <HabitCheck view={view} />
                      <span className="min-w-0 flex-1 break-words text-sm">{view.habit.title}</span>
                    </li>
                  ))}
                </ul>
              )}
              {todayQuests.length === 0 ? (
                quests.length === 0 ? (
                  <EmptyState title={t('quests.empty.title')} hint={t('quests.empty.hint')} />
                ) : (
                  <p className="text-sm text-muted">{t('dashboard.todayEmpty')}</p>
                )
              ) : (
                <ul className="flex flex-col gap-2" data-testid="today-quests">
                  {todayQuests.map((quest) => (
                    <li key={quest.id}>
                      <QuestCard
                        quest={quest}
                        completion={activeCompletions.get(quest.id)}
                        now={now}
                        compact
                      />
                    </li>
                  ))}
                </ul>
              )}

              {upcoming.length > 0 && (
                <>
                  <h3 className="mb-2 mt-5 font-sans text-sm font-medium text-muted">
                    {t('dashboard.available')}
                  </h3>
                  <ul className="flex flex-col gap-2" data-testid="available-quests">
                    {upcoming.slice(0, UPCOMING_LIMIT).map((quest) => (
                      <li key={quest.id}>
                        <QuestCard quest={quest} completion={undefined} now={now} compact />
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </>
          )}

          <Link
            to="/quests"
            className="mt-4 inline-flex items-center gap-1.5 text-sm text-primary underline-offset-4 hover:underline"
          >
            {hiddenUpcoming > 0
              ? t('dashboard.moreQuests', { count: hiddenUpcoming })
              : t('dashboard.allQuests')}
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </Panel>

        <div className="flex flex-col gap-4">
          {campaigns.length > 0 && (
            <Panel className="p-4 sm:p-5" data-testid="dashboard-campaigns">
              <PanelTitle>{t('dashboard.campaigns')}</PanelTitle>
              <ul className="flex flex-col gap-3">
                {campaigns.map((campaign) => {
                  const progress = campaignProgress(campaign, quests);
                  return (
                    <li key={campaign.id}>
                      <Link to={`/campaigns/${campaign.id}`} className="group block">
                        <span className="flex items-baseline justify-between gap-3">
                          <span className="min-w-0 truncate font-medium group-hover:text-primary">
                            {campaign.title}
                          </span>
                          <span className="shrink-0 text-sm tabular-nums text-muted">
                            {progress.done} / {progress.total}
                          </span>
                        </span>
                        <span className="mt-1.5 block">
                          <ProgressBar fraction={progress.fraction} label={campaign.title} />
                        </span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </Panel>
          )}

          {mainGoals.length > 0 && (
            <Panel className="p-4 sm:p-5" data-testid="dashboard-goals">
              <PanelTitle
                aside={
                  <Link
                    to="/goals"
                    className="text-sm text-primary underline-offset-4 hover:underline"
                  >
                    {t('dashboard.allGoals')}
                  </Link>
                }
              >
                {t('dashboard.goals')}
              </PanelTitle>
              <ul className="flex flex-col gap-3">
                {mainGoals.map((goal) => {
                  const progress = goalProgress(goal, quests, allGoals);
                  return (
                    <li key={goal.id}>
                      <span className="flex items-baseline justify-between gap-3">
                        <span className="min-w-0 truncate">{goal.title}</span>
                        <span className="shrink-0 text-sm tabular-nums text-muted">
                          {Math.round(progress.fraction * 100)}%
                        </span>
                      </span>
                      <span className="mt-1.5 block">
                        <ProgressBar fraction={progress.fraction} label={goal.title} />
                      </span>
                    </li>
                  );
                })}
              </ul>
            </Panel>
          )}

          <Panel className="p-4 sm:p-5">
            <PanelTitle>{t('dashboard.stats')}</PanelTitle>
            <dl className="grid grid-cols-2 gap-3">
              {(
                [
                  ['dashboard.stat.today', stats.today],
                  ['dashboard.stat.week', stats.week],
                  ['dashboard.stat.total', stats.total],
                  ['dashboard.stat.totalXp', progress.totalXp],
                ] as const
              ).map(([key, value]) => (
                <div key={key} className="rounded-xl border border-line/70 p-3">
                  <dd className="font-display text-2xl font-semibold tabular-nums">
                    {formatNumber(value, language)}
                  </dd>
                  <dt className="mt-0.5 text-sm text-muted">{t(key)}</dt>
                </div>
              ))}
            </dl>
          </Panel>

          <Panel className="p-4 sm:p-5">
            <PanelTitle>{t('dashboard.recentXp')}</PanelTitle>
            {ledger.length === 0 ? (
              <p className="text-sm text-muted">{t('dashboard.recentXpEmpty')}</p>
            ) : (
              <ul className="flex flex-col divide-y divide-line/60">
                {ledger.slice(0, 6).map((entry) => (
                  <li key={entry.id} className="flex items-baseline gap-3 py-2 text-sm">
                    <span className="min-w-0 flex-1 truncate">
                      {entry.note || t(`ledger.source.${entry.sourceKind}`)}
                    </span>
                    <span className="shrink-0 text-xs text-muted">
                      {formatDateTime(entry.createdAt, language, settings.timeZone)}
                    </span>
                    <span
                      className={cn(
                        'w-16 shrink-0 text-right font-display font-semibold tabular-nums',
                        entry.amount >= 0 ? 'text-primary' : 'text-muted',
                      )}
                    >
                      {entry.amount >= 0 ? '+' : '−'}
                      {Math.abs(entry.amount)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>
      </div>
    </div>
  );
}
