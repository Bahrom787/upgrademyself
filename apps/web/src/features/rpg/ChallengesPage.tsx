import {
  addDays,
  buildChallengeViews,
  CHALLENGE_METRICS,
  CHALLENGE_TEMPLATES,
  challengeFromTemplate,
  dayKey,
  type ChallengeData,
  type ChallengeMetric,
  type ChallengeView,
} from '@system/core';
import { Flag, Plus, Trash2 } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { useActions } from '@/data/actions';
import {
  useChallenges,
  useCompletions,
  useFocusSessions,
  useHabitCompletions,
  useReadingSessions,
  useSettings,
  useXpLedger,
} from '@/data/queries';
import { useNow } from '@/data/use-now';
import { ProgressBar } from '@/features/goals/GoalsPage';
import { Button } from '@/ui/Button';
import { cn } from '@/ui/cn';
import { Dialog } from '@/ui/Dialog';
import { Chip, Field, Input, Select } from '@/ui/Field';
import { EmptyState, PageHeader, Panel, PanelTitle } from '@/ui/Panel';

const TONE = {
  active: 'primary',
  reached: 'success',
  completed: 'success',
  ended: 'neutral',
  upcoming: 'neutral',
} as const;

function CustomDialog({ today, onClose }: { today: string; onClose: () => void }) {
  const { t } = useTranslation();
  const actions = useActions();
  const [title, setTitle] = useState('');
  const [metric, setMetric] = useState<ChallengeMetric>('quests');
  const [target, setTarget] = useState('5');
  const [days, setDays] = useState('7');
  const [error, setError] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const goal = Number.parseInt(target, 10);
    const length = Number.parseInt(days, 10);
    if (!title.trim() || !(goal >= 1) || !(length >= 1 && length <= 90)) return setError(true);
    const saved = await actions.createChallenge({
      title,
      metric,
      target: goal,
      startDay: today,
      endDay: addDays(today, length - 1),
      // The reward grows with the length of the challenge, within a fixed ceiling.
      xpReward: Math.min(300, 40 + length * 10),
    });
    if (saved) onClose();
  };

  return (
    <Dialog
      open
      onOpenChange={(open) => !open && onClose()}
      title={t('challenges.new')}
      size="sm"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button variant="primary" type="submit" form="challenge-form">
            {t('challenges.start')}
          </Button>
        </>
      }
    >
      <form
        id="challenge-form"
        onSubmit={(event) => void submit(event)}
        noValidate
        className="grid gap-4"
      >
        <Field
          label={t('challenges.form.title')}
          htmlFor="challenge-title"
          error={error ? t('challenges.form.invalid') : undefined}
        >
          <Input
            id="challenge-title"
            autoFocus
            maxLength={120}
            value={title}
            onChange={(event) => {
              setTitle(event.target.value);
              setError(false);
            }}
          />
        </Field>
        <Field label={t('challenges.form.metric')} htmlFor="challenge-metric">
          <Select
            id="challenge-metric"
            value={metric}
            onChange={(event) => setMetric(event.target.value as ChallengeMetric)}
          >
            {CHALLENGE_METRICS.map((id) => (
              <option key={id} value={id}>
                {t(`challenges.metric.${id}`)}
              </option>
            ))}
          </Select>
        </Field>
        <div className="grid grid-cols-2 gap-4">
          <Field label={t('challenges.form.target')} htmlFor="challenge-target">
            <Input
              id="challenge-target"
              type="number"
              inputMode="numeric"
              min={1}
              value={target}
              onChange={(event) => setTarget(event.target.value)}
            />
          </Field>
          <Field label={t('challenges.form.days')} htmlFor="challenge-days">
            <Input
              id="challenge-days"
              type="number"
              inputMode="numeric"
              min={1}
              max={90}
              value={days}
              onChange={(event) => setDays(event.target.value)}
            />
          </Field>
        </div>
        <p className="text-sm text-muted">{t('challenges.form.hint')}</p>
      </form>
    </Dialog>
  );
}

function Card({ view, data }: { view: ChallengeView; data: ChallengeData }) {
  const { t } = useTranslation();
  const actions = useActions();
  const { challenge } = view;
  return (
    <article
      className={cn(
        'sys-window flex h-full flex-col gap-2 p-4',
        view.state === 'ended' && 'opacity-70',
      )}
      data-testid="challenge"
      data-state={view.state}
    >
      <div className="flex items-start gap-2">
        <h2 className="min-w-0 flex-1 break-words font-sans text-base font-medium">
          {challenge.title}
        </h2>
        <button
          type="button"
          className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-muted hover:bg-danger/10 hover:text-danger"
          aria-label={t('challenges.delete', { title: challenge.title })}
          onClick={() => void actions.deleteChallenge(challenge.id)}
        >
          <Trash2 className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        <Chip tone={TONE[view.state]}>{t(`challenges.state.${view.state}`)}</Chip>
        <Chip tone="primary" className="font-display font-semibold tabular-nums">
          +{challenge.xpReward} XP
        </Chip>
        {(view.state === 'active' || view.state === 'reached') && (
          <span className="text-sm text-muted">
            {t('challenges.daysLeft', { count: view.daysLeft })}
          </span>
        )}
      </div>
      <div className="mt-auto flex flex-col gap-1.5 pt-1">
        <ProgressBar fraction={view.fraction} label={challenge.title} />
        <p className="text-sm tabular-nums text-muted" data-testid="challenge-progress">
          {t(`challenges.metric.${challenge.metric}`)}: {Math.min(view.progress, challenge.target)}{' '}
          / {challenge.target}
        </p>
      </div>
      {view.state === 'reached' && (
        <div>
          <Button
            size="sm"
            variant="primary"
            onClick={() => void actions.claimChallenge(challenge, data)}
          >
            <Flag className="h-4 w-4" aria-hidden="true" />
            {t('challenges.claim')}
          </Button>
        </div>
      )}
      {view.state === 'ended' && <p className="text-sm text-muted">{t('challenges.endedHint')}</p>}
    </article>
  );
}

export function ChallengesPage() {
  const { t } = useTranslation();
  const settings = useSettings();
  const actions = useActions();
  const challenges = useChallenges();
  const data: ChallengeData = {
    completions: useCompletions(),
    focusSessions: useFocusSessions(),
    habitCompletions: useHabitCompletions(),
    readingSessions: useReadingSessions(),
    ledger: useXpLedger(),
    timeZone: settings.timeZone,
  };
  const today = dayKey(useNow(), settings.timeZone);
  const views = buildChallengeViews(challenges, data, today);
  const [custom, setCustom] = useState(false);
  const order = { reached: 0, active: 1, upcoming: 2, completed: 3, ended: 4 } as const;

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title={t('nav.challenges')}
        lead={t('challenges.lead')}
        actions={
          <Button variant="primary" onClick={() => setCustom(true)}>
            <Plus className="h-5 w-5" aria-hidden="true" />
            {t('challenges.new')}
          </Button>
        }
      />
      <Panel className="p-4">
        <PanelTitle>{t('challenges.templates')}</PanelTitle>
        <ul className="flex flex-wrap gap-2">
          {CHALLENGE_TEMPLATES.map((template) => (
            <li key={template.key}>
              <Button
                size="sm"
                onClick={() => {
                  const input = challengeFromTemplate(
                    template.key,
                    t(`challenges.template.${template.key}`),
                    today,
                  );
                  if (input) void actions.createChallenge(input);
                }}
              >
                {t(`challenges.template.${template.key}`)}
              </Button>
            </li>
          ))}
        </ul>
      </Panel>
      {views.length === 0 ? (
        <EmptyState title={t('challenges.empty.title')} hint={t('challenges.empty.hint')} />
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3" data-testid="challenge-list">
          {[...views]
            .sort((a, b) => order[a.state] - order[b.state])
            .map((view) => (
              <li key={view.challenge.id}>
                <Card view={view} data={data} />
              </li>
            ))}
        </ul>
      )}
      {custom && <CustomDialog today={today} onClose={() => setCustom(false)} />}
    </div>
  );
}
