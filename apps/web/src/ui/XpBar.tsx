import type { LevelProgress } from '@system/core';
import { useTranslation } from 'react-i18next';
import type { Language } from '@system/core';
import { formatNumber } from '@/data/format';

export function XpBar({ progress, compact }: { progress: LevelProgress; compact?: boolean }) {
  const { t, i18n } = useTranslation();
  const language = i18n.language as Language;
  const percent = Math.round(progress.fraction * 100);
  return (
    <div>
      <div
        className="xp-track"
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={progress.xpForNextLevel}
        aria-valuenow={progress.xpIntoLevel}
        aria-label={t('player.xpToNext', { level: progress.level + 1 })}
      >
        <div className="xp-fill" style={{ width: `${Math.max(progress.fraction * 100, 0)}%` }} />
      </div>
      {!compact && (
        <div className="mt-1.5 flex justify-between gap-3 text-sm text-muted">
          <span className="tabular-nums">
            <span className="text-fg" data-testid="xp-into-level">
              {formatNumber(progress.xpIntoLevel, language)}
            </span>{' '}
            / {formatNumber(progress.xpForNextLevel, language)} XP
          </span>
          <span className="tabular-nums">{percent}%</span>
        </div>
      )}
    </div>
  );
}
