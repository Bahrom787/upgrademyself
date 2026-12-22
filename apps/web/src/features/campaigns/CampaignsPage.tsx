import {
  blankCampaign,
  CAMPAIGN_IDEAS,
  campaignProgress,
  roadToChina,
  type CampaignInput,
  type Language,
} from '@system/core';
import { Plus } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate } from 'react-router';
import { useActions } from '@/data/actions';
import { formatDay } from '@/data/format';
import { useCampaigns, useQuests, useSettings } from '@/data/queries';
import { ProgressBar } from '@/features/goals/GoalsPage';
import { Button } from '@/ui/Button';
import { Dialog } from '@/ui/Dialog';
import { Chip, Input } from '@/ui/Field';
import { EmptyState, PageHeader } from '@/ui/Panel';
import { Cover } from './Cover';

function NewCampaignDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t, i18n } = useTranslation();
  const actions = useActions();
  const navigate = useNavigate();
  const existing = new Set(useCampaigns().map((campaign) => campaign.title));
  const [title, setTitle] = useState('');

  const create = async (input: CampaignInput) => {
    const created = await actions.createCampaign(input);
    if (created) {
      onClose();
      setTitle('');
      await navigate(`/campaigns/${created.id}`);
    }
  };
  const blank = (name: string) => blankCampaign(name, t('campaigns.firstChapter'));

  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()} title={t('campaigns.new')}>
      <div className="grid gap-5">
        {!existing.has('ROAD TO CHINA') && (
          <button
            type="button"
            className="sys-window flex items-center gap-4 p-3 text-left transition-colors hover:border-primary"
            onClick={() => void create(roadToChina(i18n.language as Language))}
          >
            <Cover cover="route" className="h-16 w-16 shrink-0 rounded-lg" />
            <span className="min-w-0">
              <span className="block font-display text-lg font-semibold tracking-wide">
                ROAD TO CHINA
              </span>
              <span className="block text-sm text-muted">{t('campaigns.template.china')}</span>
            </span>
          </button>
        )}

        <section>
          <h3 className="mb-2 font-sans text-sm font-medium text-muted">
            {t('campaigns.template.ideas')}
          </h3>
          <ul className="flex flex-wrap gap-2">
            {CAMPAIGN_IDEAS.filter((name) => !existing.has(name)).map((name) => (
              <li key={name}>
                <Button size="sm" onClick={() => void create(blank(name))}>
                  {name}
                </Button>
              </li>
            ))}
          </ul>
        </section>

        <form
          className="flex gap-2"
          onSubmit={(event: FormEvent) => {
            event.preventDefault();
            if (title.trim()) void create(blank(title.trim()));
          }}
        >
          <Input
            value={title}
            maxLength={120}
            placeholder={t('campaigns.template.custom')}
            aria-label={t('campaigns.template.custom')}
            onChange={(event) => setTitle(event.target.value)}
          />
          <Button variant="primary" type="submit" disabled={!title.trim()}>
            {t('campaigns.create')}
          </Button>
        </form>
      </div>
    </Dialog>
  );
}

export function CampaignsPage() {
  const { t, i18n } = useTranslation();
  const campaigns = useCampaigns();
  const quests = useQuests();
  const settings = useSettings();
  const [creating, setCreating] = useState(false);

  return (
    <>
      <PageHeader
        title={t('nav.campaigns')}
        lead={t('campaigns.lead')}
        actions={
          <Button variant="primary" onClick={() => setCreating(true)}>
            <Plus className="h-5 w-5" aria-hidden="true" />
            {t('campaigns.new')}
          </Button>
        }
      />

      {campaigns.length === 0 ? (
        <EmptyState
          title={t('campaigns.empty.title')}
          hint={t('campaigns.empty.hint')}
          action={
            <Button variant="primary" onClick={() => setCreating(true)}>
              <Plus className="h-5 w-5" aria-hidden="true" />
              {t('campaigns.empty.action')}
            </Button>
          }
        />
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3" data-testid="campaign-list">
          {campaigns.map((campaign) => {
            const progress = campaignProgress(campaign, quests);
            return (
              <li key={campaign.id}>
                <Link
                  to={`/campaigns/${campaign.id}`}
                  className="sys-window block overflow-hidden transition-colors hover:border-muted"
                >
                  <Cover cover={campaign.cover} className="h-28" />
                  <div className="p-4">
                    <h2 className="break-words text-lg">{campaign.title}</h2>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      <Chip
                        tone={
                          campaign.status === 'completed'
                            ? 'success'
                            : campaign.status === 'active'
                              ? 'primary'
                              : 'neutral'
                        }
                      >
                        {t(`campaigns.status.${campaign.status}`)}
                      </Chip>
                      {campaign.deadline && (
                        <Chip>
                          {formatDay(
                            campaign.deadline,
                            i18n.language as Language,
                            settings.timeZone,
                          )}
                        </Chip>
                      )}
                    </div>
                    <p className="mb-1 mt-3 flex justify-between text-sm text-muted">
                      <span>
                        {t('campaigns.stagesDone', { done: progress.done, total: progress.total })}
                      </span>
                      <span className="tabular-nums">{Math.round(progress.fraction * 100)}%</span>
                    </p>
                    <ProgressBar fraction={progress.fraction} label={campaign.title} />
                  </div>
                </Link>
              </li>
            );
          })}
        </ul>
      )}

      <NewCampaignDialog open={creating} onClose={() => setCreating(false)} />
    </>
  );
}
