import { buildAchievementViews, type Language } from '@system/core';
import { Coins } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { formatDay } from '@/data/format';
import { useAchievementStats, useAchievementUnlocks, useSettings } from '@/data/queries';
import { ProgressBar } from '@/features/goals/GoalsPage';
import { cn } from '@/ui/cn';
import { Chip } from '@/ui/Field';
import { PageHeader, Panel } from '@/ui/Panel';

/** Hexagonal badge: lit when earned, an outline while still ahead. */
function Badge({ earned }: { earned: boolean }) {
  return (
    <svg
      viewBox="0 0 48 48"
      className={cn('h-12 w-12 shrink-0', earned ? 'text-warn' : 'text-line')}
      aria-hidden="true"
    >
      <path
        d="M24 3 42.2 13.5v21L24 45 5.8 34.5v-21Z"
        fill={earned ? 'color-mix(in srgb, currentColor 18%, transparent)' : 'none'}
        stroke="currentColor"
        strokeWidth="2"
      />
      {earned ? (
        <path
          d="m15 24 6 6 12-13"
          fill="none"
          stroke="currentColor"
          strokeWidth="3"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      ) : (
        <circle cx="24" cy="24" r="3" fill="currentColor" />
      )}
    </svg>
  );
}

export function AchievementsPage() {
  const { t, i18n } = useTranslation();
  const language = i18n.language as Language;
  const settings = useSettings();
  const views = buildAchievementViews(useAchievementStats(), useAchievementUnlocks(), language);
  const earned = views.filter((view) => view.unlockedAt !== null);
  // Earned first (newest on top), then the closest to being earned.
  const sorted = [...views].sort((a, b) =>
    a.unlockedAt && b.unlockedAt
      ? b.unlockedAt.localeCompare(a.unlockedAt)
      : a.unlockedAt
        ? -1
        : b.unlockedAt
          ? 1
          : b.fraction - a.fraction,
  );

  return (
    <div className="flex flex-col gap-4">
      <PageHeader title={t('nav.achievements')} lead={t('achievements.lead')} />
      <Panel marked className="p-5">
        <p
          className="font-display text-2xl font-semibold tabular-nums"
          data-testid="achievements-count"
        >
          {t('achievements.count', { earned: earned.length, total: views.length })}
        </p>
        <div className="mt-3">
          <ProgressBar fraction={earned.length / views.length} label={t('nav.achievements')} />
        </div>
      </Panel>
      <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3" data-testid="achievement-list">
        {sorted.map((view) => (
          <li key={view.def.id}>
            <article
              className={cn(
                'sys-window flex h-full gap-3 p-4',
                view.unlockedAt && 'border-warn/50',
              )}
              data-testid="achievement"
              data-earned={view.unlockedAt !== null}
            >
              <Badge earned={view.unlockedAt !== null} />
              <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                <h2 className="break-words font-sans text-base font-medium">{view.name}</h2>
                <p className="break-words text-sm text-muted">{view.description}</p>
                <div className="mt-auto flex flex-wrap items-center gap-1.5 pt-1">
                  <Chip tone="warn">
                    <Coins className="h-3 w-3" aria-hidden="true" />+{view.def.credits}
                  </Chip>
                  {view.unlockedAt ? (
                    <span className="text-sm text-muted">
                      {formatDay(view.unlockedAt, language, settings.timeZone)}
                    </span>
                  ) : (
                    <span className="text-sm tabular-nums text-muted">
                      {view.current} / {view.def.target}
                    </span>
                  )}
                </div>
                {!view.unlockedAt && <ProgressBar fraction={view.fraction} label={view.name} />}
              </div>
            </article>
          </li>
        ))}
      </ul>
    </div>
  );
}
