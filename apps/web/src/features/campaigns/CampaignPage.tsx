import {
  campaignProgress,
  type Campaign,
  type Language,
  type Requirement,
  type StageProgress,
} from '@system/core';
import {
  ArrowLeft,
  Check,
  ExternalLink,
  Flag,
  Pause,
  Pencil,
  Play,
  Plus,
  RotateCcw,
  Trash2,
  X,
} from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate, useParams } from 'react-router';
import { useActions } from '@/data/actions';
import { formatDay, formatNumber } from '@/data/format';
import {
  useActiveCompletions,
  useCampaigns,
  useGoals,
  useQuests,
  useSettings,
} from '@/data/queries';
import { useUi } from '@/data/ui-store';
import { useNow } from '@/data/use-now';
import { ProgressBar } from '@/features/goals/GoalsPage';
import { QuestCard } from '@/features/quests/QuestCard';
import { Button } from '@/ui/Button';
import { cn } from '@/ui/cn';
import { Dialog } from '@/ui/Dialog';
import { Chip, Input } from '@/ui/Field';
import { EmptyState, Panel, PanelTitle } from '@/ui/Panel';
import { Cover } from './Cover';

/** Only plain web links become clickable. */
function safeUrl(value: string): string | null {
  try {
    const url = new URL(value.trim());
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : null;
  } catch {
    return null;
  }
}

function RequirementRow({
  row,
  onChange,
  onRemove,
}: {
  row: Requirement;
  onChange: (patch: Partial<Requirement>) => void;
  onRemove: () => void;
}) {
  const { t } = useTranslation();
  const [draft, setDraft] = useState(row);
  const commit = (field: keyof Requirement) => {
    if (draft[field] !== row[field]) onChange({ [field]: draft[field] });
  };
  const bind = (field: 'label' | 'value' | 'source' | 'checkedAt') => ({
    value: draft[field],
    onChange: (event: { target: { value: string } }) =>
      setDraft((current) => ({ ...current, [field]: event.target.value })),
    onBlur: () => commit(field),
  });
  const link = safeUrl(row.source);

  return (
    <li className="grid gap-2 rounded-xl border border-line/70 p-3">
      <div className="flex items-center gap-2">
        <Input
          aria-label={t('campaigns.requirements.label')}
          className="font-medium"
          maxLength={160}
          {...bind('label')}
        />
        <Button
          variant="ghost"
          size="icon"
          aria-label={t('campaigns.requirements.remove', { label: row.label })}
          onClick={onRemove}
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </Button>
      </div>
      <div className="grid gap-2 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_10rem]">
        <Input
          aria-label={t('campaigns.requirements.value')}
          placeholder={t('campaigns.requirements.value')}
          maxLength={500}
          {...bind('value')}
        />
        <div className="flex min-w-0 items-center gap-1">
          <Input
            aria-label={t('campaigns.requirements.source')}
            placeholder={t('campaigns.requirements.source')}
            maxLength={500}
            {...bind('source')}
          />
          {link && (
            <a
              href={link}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex h-11 w-9 shrink-0 items-center justify-center rounded-lg text-muted hover:text-primary"
              aria-label={t('campaigns.requirements.open')}
            >
              <ExternalLink className="h-4 w-4" aria-hidden="true" />
            </a>
          )}
        </div>
        <Input
          type="date"
          aria-label={t('campaigns.requirements.checkedAt')}
          {...bind('checkedAt')}
        />
      </div>
    </li>
  );
}

function StageRow({
  campaign,
  item,
  index,
  last,
}: {
  campaign: Campaign;
  item: StageProgress;
  index: number;
  last: boolean;
}) {
  const { t } = useTranslation();
  const actions = useActions();
  const now = useNow();
  const completions = useActiveCompletions(now);
  const openQuestEditor = useUi((state) => state.openQuestEditor);
  const locked = campaign.status === 'completed';

  return (
    <li className="flex gap-3" data-testid="stage" data-passed={item.passed}>
      <div className="flex w-10 shrink-0 flex-col items-center">
        <span
          className={cn(
            'flex h-10 w-10 shrink-0 items-center justify-center rounded-full border-2 font-display text-sm font-semibold',
            item.passed
              ? 'border-success bg-success/15 text-success'
              : item.fraction > 0
                ? 'border-primary text-primary'
                : 'border-line text-muted',
          )}
        >
          {item.passed ? <Check className="h-5 w-5" aria-hidden="true" /> : index}
        </span>
        {!last && (
          <span
            className={cn('my-1 w-0.5 flex-1', item.passed ? 'bg-success/60' : 'bg-line')}
            aria-hidden="true"
          />
        )}
      </div>

      <div className={cn('min-w-0 flex-1', !last && 'pb-5')}>
        <div className="flex min-h-10 flex-wrap items-center gap-x-3 gap-y-1">
          <h3 className="min-w-0 flex-1 break-words font-sans text-base font-medium">
            {item.stage.title}
          </h3>
          {item.quests.length > 0 && (
            <span className="text-sm tabular-nums text-muted">
              {t('campaigns.stageQuests', {
                done: Math.round(item.fraction * item.quests.length),
                total: item.quests.length,
              })}
            </span>
          )}
        </div>

        {item.quests.length > 0 && (
          <ul className="mt-2 flex flex-col gap-2">
            {item.quests.map((quest) => (
              <li key={quest.id}>
                <QuestCard quest={quest} completion={completions.get(quest.id)} now={now} compact />
              </li>
            ))}
          </ul>
        )}

        {!locked && (
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              variant="ghost"
              className="-ml-2"
              onClick={() =>
                openQuestEditor(undefined, { campaignId: campaign.id, stageId: item.stage.id })
              }
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              {t('campaigns.newQuest')}
            </Button>
            {(item.quests.length === 0 || item.stage.done) && (
              <label className="flex min-h-9 cursor-pointer items-center gap-2 text-sm text-muted">
                <input
                  type="checkbox"
                  className="h-4 w-4 accent-[var(--sys-primary)]"
                  checked={item.stage.done}
                  onChange={() => void actions.toggleStage(campaign.id, item.stage.id)}
                />
                {t('campaigns.markPassed')}
              </label>
            )}
          </div>
        )}
      </div>
    </li>
  );
}

export function CampaignPage() {
  const { t, i18n } = useTranslation();
  const language = i18n.language as Language;
  const { id } = useParams();
  const navigate = useNavigate();
  const campaign = useCampaigns().find((item) => item.id === id);
  const quests = useQuests();
  const goals = useGoals();
  const settings = useSettings();
  const actions = useActions();
  const now = useNow();
  const completions = useActiveCompletions(now);
  const openCampaignEditor = useUi((state) => state.openCampaignEditor);
  const [confirmDelete, setConfirmDelete] = useState(false);

  if (!campaign) {
    return (
      <EmptyState
        title={t('campaigns.notFound')}
        action={
          <Link to="/campaigns" className="text-primary underline-offset-4 hover:underline">
            {t('campaigns.back')}
          </Link>
        }
      />
    );
  }

  const progress = campaignProgress(campaign, quests);
  const ready = progress.total > 0 && progress.done === progress.total;
  const completed = campaign.status === 'completed';
  const goal = goals.find((item) => item.id === campaign.goalId);
  let stageNumber = 0;

  const saveRequirements = (change: (rows: Requirement[]) => Requirement[]) =>
    void actions.updateCampaign(campaign.id, (current) => ({
      requirements: change(current.requirements),
    }));

  return (
    <div className="flex flex-col gap-4">
      <Link
        to="/campaigns"
        className="inline-flex items-center gap-1.5 self-start text-sm text-muted hover:text-fg"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        {t('campaigns.back')}
      </Link>

      <Panel marked className="overflow-hidden">
        <Cover cover={campaign.cover} className="h-24 sm:h-32" />
        <div className="p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <h1 className="break-words text-2xl sm:text-3xl">{campaign.title}</h1>
              {campaign.description && (
                <p className="mt-1 max-w-[70ch] break-words text-muted">{campaign.description}</p>
              )}
            </div>
            <div className="flex flex-wrap gap-2">
              {completed ? (
                <Button onClick={() => void actions.reopenCampaign(campaign.id)}>
                  <RotateCcw className="h-4 w-4" aria-hidden="true" />
                  {t('campaigns.reopen')}
                </Button>
              ) : (
                <>
                  <Button
                    variant="primary"
                    disabled={!ready}
                    title={ready ? undefined : t('campaigns.notReady')}
                    onClick={() => void actions.completeCampaign(campaign)}
                  >
                    <Flag className="h-4 w-4" aria-hidden="true" />
                    {t('campaigns.complete')}
                  </Button>
                  <Button onClick={() => openCampaignEditor(campaign.id)}>
                    <Pencil className="h-4 w-4" aria-hidden="true" />
                    {t('skills.edit')}
                  </Button>
                  <Button
                    variant="ghost"
                    onClick={() =>
                      void actions.setCampaignStatus(
                        campaign.id,
                        campaign.status === 'active' ? 'paused' : 'active',
                      )
                    }
                  >
                    {campaign.status === 'active' ? (
                      <Pause className="h-4 w-4" aria-hidden="true" />
                    ) : (
                      <Play className="h-4 w-4" aria-hidden="true" />
                    )}
                    {t(campaign.status === 'active' ? 'goals.pause' : 'goals.resume')}
                  </Button>
                </>
              )}
              <Button
                variant="ghost"
                size="icon"
                aria-label={t('campaigns.delete')}
                onClick={() => setConfirmDelete(true)}
              >
                <Trash2 className="h-4 w-4" aria-hidden="true" />
              </Button>
            </div>
          </div>

          <div className="mt-3 flex flex-wrap gap-1.5">
            <Chip
              tone={completed ? 'success' : campaign.status === 'active' ? 'primary' : 'neutral'}
            >
              {t(`campaigns.status.${campaign.status}`)}
            </Chip>
            <Chip>
              +{formatNumber(campaign.xpReward, language)} XP
              {campaign.creditReward > 0 &&
                `, +${formatNumber(campaign.creditReward, language)} SC`}
            </Chip>
            {campaign.deadline && (
              <Chip>{formatDay(campaign.deadline, language, settings.timeZone)}</Chip>
            )}
            {goal && <Chip tone="accent">{goal.title}</Chip>}
          </div>

          <p className="mb-1 mt-4 flex justify-between text-sm text-muted">
            <span data-testid="campaign-progress">
              {t('campaigns.stagesDone', { done: progress.done, total: progress.total })}
            </span>
            <span className="tabular-nums">{Math.round(progress.fraction * 100)}%</span>
          </p>
          <ProgressBar fraction={progress.fraction} label={campaign.title} />
          {!completed && !ready && progress.total > 0 && (
            <p className="mt-2 text-sm text-muted">{t('campaigns.notReady')}</p>
          )}
        </div>
      </Panel>

      {progress.total === 0 ? (
        <Panel className="p-5">
          <EmptyState
            title={t('campaigns.noStages.title')}
            hint={t('campaigns.noStages.hint')}
            action={
              <Button variant="primary" onClick={() => openCampaignEditor(campaign.id)}>
                <Pencil className="h-4 w-4" aria-hidden="true" />
                {t('campaigns.noStages.action')}
              </Button>
            }
          />
        </Panel>
      ) : (
        campaign.chapters.map((chapter, chapterIndex) => {
          const stages = progress.stages.filter((item) => item.chapterId === chapter.id);
          if (stages.length === 0) return null;
          return (
            <Panel key={chapter.id} className="p-5" data-testid="chapter">
              <PanelTitle
                aside={
                  <span className="text-sm tabular-nums text-muted">
                    {stages.filter((item) => item.passed).length} / {stages.length}
                  </span>
                }
              >
                <span className="text-muted">
                  {t('campaigns.chapter', { number: chapterIndex + 1 })}
                </span>{' '}
                {chapter.title}
              </PanelTitle>
              <ol>
                {stages.map((item, index) => {
                  stageNumber += 1;
                  return (
                    <StageRow
                      key={item.stage.id}
                      campaign={campaign}
                      item={item}
                      index={stageNumber}
                      last={index === stages.length - 1}
                    />
                  );
                })}
              </ol>
            </Panel>
          );
        })
      )}

      {progress.looseQuests.length > 0 && (
        <Panel className="p-5">
          <PanelTitle>{t('campaigns.looseQuests')}</PanelTitle>
          <ul className="flex flex-col gap-2">
            {progress.looseQuests.map((quest) => (
              <li key={quest.id}>
                <QuestCard quest={quest} completion={completions.get(quest.id)} now={now} compact />
              </li>
            ))}
          </ul>
        </Panel>
      )}

      <Panel className="p-5">
        <PanelTitle>{t('campaigns.requirements.title')}</PanelTitle>
        <p className="mb-3 max-w-[72ch] text-sm text-muted">{t('campaigns.requirements.hint')}</p>
        {campaign.requirements.length > 0 && (
          <ul className="mb-3 flex flex-col gap-2" data-testid="requirements">
            {campaign.requirements.map((row) => (
              <RequirementRow
                key={row.id}
                row={row}
                onChange={(patch) =>
                  saveRequirements((rows) =>
                    rows.map((item) => (item.id === row.id ? { ...item, ...patch } : item)),
                  )
                }
                onRemove={() =>
                  saveRequirements((rows) => rows.filter((item) => item.id !== row.id))
                }
              />
            ))}
          </ul>
        )}
        <Button
          size="sm"
          disabled={campaign.requirements.length >= 60}
          onClick={() =>
            saveRequirements((rows) => [
              ...rows,
              {
                id: crypto.randomUUID(),
                label: t('campaigns.requirements.newLabel'),
                value: '',
                source: '',
                checkedAt: '',
              },
            ])
          }
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          {t('campaigns.requirements.add')}
        </Button>
      </Panel>

      <Dialog
        open={confirmDelete}
        onOpenChange={setConfirmDelete}
        title={t('campaigns.deleteConfirm.title')}
        description={t('campaigns.deleteConfirm.body')}
        size="sm"
        footer={
          <>
            <Button variant="ghost" onClick={() => setConfirmDelete(false)}>
              {t('common.cancel')}
            </Button>
            <Button
              variant="danger"
              onClick={() => {
                setConfirmDelete(false);
                void actions.deleteCampaign(campaign).then(() => navigate('/campaigns'));
              }}
            >
              {t('common.delete')}
            </Button>
          </>
        }
      >
        <p className="break-words font-medium">{campaign.title}</p>
      </Dialog>
    </div>
  );
}
