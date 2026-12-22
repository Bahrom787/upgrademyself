import { classProgress, classTitleTiers, type Language } from '@system/core';
import { Star } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useActions } from '@/data/actions';
import { formatNumber } from '@/data/format';
import { useClasses, useLedgerStats, usePlayer, useSkills } from '@/data/queries';
import { Button } from '@/ui/Button';

/** Level, XP, linked skills and unlocked titles of every chosen class. */
export function ClassProgress() {
  const { t, i18n } = useTranslation();
  const language = i18n.language as Language;
  const { character } = usePlayer();
  const classes = useClasses();
  const skills = useSkills();
  const stats = useLedgerStats();
  const actions = useActions();

  const chosen = character.classIds.flatMap((id) => classes.find((item) => item.id === id) ?? []);
  if (chosen.length === 0) {
    return <p className="text-sm text-muted">{t('profile.classProgress.empty')}</p>;
  }

  return (
    <ul className="grid gap-3 md:grid-cols-2" data-testid="class-progress">
      {chosen.map((item) => {
        const xp = stats.byClass[item.id] ?? 0;
        const progress = classProgress(xp);
        const titles = classTitleTiers(xp);
        const linked = skills.filter((skill) => skill.classId === item.id);
        return (
          <li key={item.id} className="rounded-xl border border-line/70 p-3">
            <div className="flex items-baseline gap-2">
              {character.primaryClassId === item.id && (
                <Star
                  className="h-4 w-4 shrink-0 self-center text-warn"
                  fill="currentColor"
                  aria-label={t('profile.primaryClass')}
                />
              )}
              <p className="min-w-0 flex-1 truncate font-medium">{item.name}</p>
              <p className="shrink-0 font-display font-semibold tabular-nums text-primary">
                {t('player.levelShort', { level: progress.level })}
              </p>
            </div>
            <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-line/60">
              <div
                className="h-full rounded-full bg-accent transition-[width] duration-500"
                style={{ width: `${progress.fraction * 100}%` }}
              />
            </div>
            <p className="mt-1 text-xs tabular-nums text-muted">
              {formatNumber(progress.xpIntoLevel, language)} /{' '}
              {formatNumber(progress.xpForNextLevel, language)} XP
            </p>

            {linked.length > 0 && (
              <p className="mt-2 text-sm text-muted">
                {t('profile.classProgress.skills')}: {linked.map((skill) => skill.name).join(', ')}
              </p>
            )}

            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              {titles.unlocked.map((tier) => {
                const title = t(`classTitle.${tier.id}`, { name: item.name });
                const applied = character.title === title;
                return (
                  <Button
                    key={tier.id}
                    size="sm"
                    variant={applied ? 'primary' : 'outline'}
                    aria-pressed={applied}
                    title={t('profile.classProgress.useTitle')}
                    onClick={() => void actions.updateCharacter({ title: applied ? '' : title })}
                  >
                    {title}
                  </Button>
                );
              })}
              {titles.next && (
                <span className="text-sm text-muted">
                  {t('profile.classProgress.nextTitle', {
                    title: t(`classTitle.${titles.next.id}`, { name: item.name }),
                    level: titles.next.level,
                  })}
                </span>
              )}
            </div>
          </li>
        );
      })}
    </ul>
  );
}
