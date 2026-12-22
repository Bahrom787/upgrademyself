import type { Language } from '@system/core';
import { Check, HeartPulse } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { useActions } from '@/data/actions';
import { formatDay } from '@/data/format';
import { useRecovering, useSettings } from '@/data/queries';
import { useNow } from '@/data/use-now';
import { Button } from '@/ui/Button';
import { Field, Input, Textarea } from '@/ui/Field';
import { PageHeader, Panel, PanelTitle } from '@/ui/Panel';

const PROMISES = ['xp', 'rank', 'achievements', 'habits', 'penalties', 'judgement'] as const;

export function RecoveryPage() {
  const { t, i18n } = useTranslation();
  const settings = useSettings();
  const actions = useActions();
  const now = useNow();
  const recovering = useRecovering(now);
  const [until, setUntil] = useState('');
  const [note, setNote] = useState('');
  const [shift, setShift] = useState(true);
  const [error, setError] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    // The rest lasts through the chosen day: return is the start of the next one.
    const date = until ? new Date(`${until}T23:59:59`) : null;
    if (date && date <= new Date()) return setError(true);
    setError(false);
    if (
      await actions.startRecovery({ until: date, note, shiftDeadlines: shift && date !== null })
    ) {
      setNote('');
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <PageHeader title={t('nav.recovery')} lead={t('recovery.lead')} />

      <Panel marked className="p-5" data-testid="recovery-panel" data-active={recovering}>
        {recovering ? (
          <div className="flex flex-col gap-3">
            <p className="flex items-center gap-2 font-display text-lg text-success">
              <HeartPulse className="h-5 w-5" aria-hidden="true" />
              {settings.recovery.until
                ? t('recovery.activeUntil', {
                    date: formatDay(
                      settings.recovery.until,
                      i18n.language as Language,
                      settings.timeZone,
                    ),
                  })
                : t('recovery.active')}
            </p>
            {settings.recovery.note && (
              <p className="break-words rounded-lg border border-line/70 px-3 py-2 text-sm">
                {settings.recovery.note}
              </p>
            )}
            <p className="max-w-[64ch] text-muted">{t('recovery.activeBody')}</p>
            <div>
              <Button onClick={() => void actions.endRecovery()}>{t('recovery.end')}</Button>
            </div>
          </div>
        ) : (
          <form onSubmit={(event) => void submit(event)} className="grid max-w-xl gap-4">
            <Field
              label={t('recovery.until')}
              htmlFor="recovery-until"
              hint={t('recovery.untilHint')}
              error={error ? t('recovery.untilInvalid') : undefined}
            >
              <Input
                id="recovery-until"
                type="date"
                value={until}
                onChange={(event) => setUntil(event.target.value)}
              />
            </Field>
            <label className="flex min-h-11 cursor-pointer items-start gap-3">
              <input
                type="checkbox"
                className="mt-1 h-5 w-5 shrink-0 accent-[var(--sys-primary)]"
                checked={shift}
                disabled={!until}
                onChange={(event) => setShift(event.target.checked)}
              />
              <span>{t('recovery.shiftDeadlines')}</span>
            </label>
            <Field label={t('recovery.note')} htmlFor="recovery-note" hint={t('recovery.noteHint')}>
              <Textarea
                id="recovery-note"
                rows={2}
                maxLength={1000}
                value={note}
                onChange={(event) => setNote(event.target.value)}
              />
            </Field>
            <div>
              <Button variant="primary" type="submit">
                <HeartPulse className="h-4 w-4" aria-hidden="true" />
                {t('recovery.start')}
              </Button>
            </div>
          </form>
        )}
      </Panel>

      <Panel className="p-5">
        <PanelTitle>{t('recovery.promises.title')}</PanelTitle>
        <ul className="grid gap-2 sm:grid-cols-2">
          {PROMISES.map((id) => (
            <li key={id} className="flex items-start gap-2">
              <Check className="mt-0.5 h-4 w-4 shrink-0 text-success" aria-hidden="true" />
              {t(`recovery.promises.${id}`)}
            </li>
          ))}
        </ul>
      </Panel>
    </div>
  );
}
