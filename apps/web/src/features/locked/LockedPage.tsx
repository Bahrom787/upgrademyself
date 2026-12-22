import { Lock } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import type { Section } from '@/app/sections';
import { Panel } from '@/ui/Panel';

/** Honest placeholder for a section that is on the roadmap but not built yet. */
export function LockedPage({ section }: { section: Section }) {
  const { t } = useTranslation();
  const Icon = section.icon;
  return (
    <Panel className="mx-auto mt-6 flex max-w-xl flex-col items-center gap-4 p-8 text-center">
      <div className="relative">
        <Icon className="h-14 w-14 text-line" aria-hidden="true" />
        <Lock className="absolute -bottom-1 -right-2 h-6 w-6 text-muted" aria-hidden="true" />
      </div>
      <h1 className="text-2xl">{t(`nav.${section.id}`)}</h1>
      <p className="max-w-[44ch] text-muted">
        {t('locked.body', { phase: section.phase, name: t(`locked.phase.${section.phase}`) })}
      </p>
      <p className="max-w-[44ch] text-sm text-muted">{t('locked.note')}</p>
      <Link to="/" className="text-primary underline-offset-4 hover:underline">
        {t('locked.back')}
      </Link>
    </Panel>
  );
}
