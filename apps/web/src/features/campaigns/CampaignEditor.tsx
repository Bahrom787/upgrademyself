import { CAMPAIGN_COVERS, type Campaign, type Chapter } from '@system/core';
import { Plus, X } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { useActions } from '@/data/actions';
import { fromLocalInput, toLocalInput } from '@/data/format';
import { useCampaigns, useGoals } from '@/data/queries';
import { useUi } from '@/data/ui-store';
import { Button } from '@/ui/Button';
import { Dialog } from '@/ui/Dialog';
import { Field, Input, Select, Textarea } from '@/ui/Field';

function CampaignForm({ campaign, onDone }: { campaign: Campaign; onDone: () => void }) {
  const { t } = useTranslation();
  const actions = useActions();
  const goals = useGoals().filter((goal) => goal.status !== 'archived');
  const [title, setTitle] = useState(campaign.title);
  const [description, setDescription] = useState(campaign.description);
  const [cover, setCover] = useState(campaign.cover);
  const [deadline, setDeadline] = useState(toLocalInput(campaign.deadline));
  const [xpReward, setXpReward] = useState(String(campaign.xpReward));
  const [creditReward, setCreditReward] = useState(String(campaign.creditReward));
  const [goalId, setGoalId] = useState(campaign.goalId ?? '');
  const [chapters, setChapters] = useState<Chapter[]>(campaign.chapters);
  const [error, setError] = useState<string | null>(null);

  const patchChapter = (id: string, change: (chapter: Chapter) => Chapter) =>
    setChapters((current) => current.map((item) => (item.id === id ? change(item) : item)));

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const xp = Number.parseInt(xpReward, 10);
    const credits = Number.parseInt(creditReward, 10);
    if (!title.trim()) return setError(t('campaigns.form.titleRequired'));
    if (!(xp >= 0 && xp <= 20000 && credits >= 0 && credits <= 5000)) {
      return setError(t('campaigns.form.rewardInvalid'));
    }
    const saved = await actions.updateCampaign(campaign.id, {
      title,
      description,
      cover,
      deadline: fromLocalInput(deadline),
      xpReward: xp,
      creditReward: credits,
      goalId: goalId || null,
      // Unnamed chapters and stages are dropped rather than saved empty.
      chapters: chapters
        .filter((chapter) => chapter.title.trim())
        .map((chapter) => ({
          ...chapter,
          title: chapter.title.trim(),
          stages: chapter.stages.filter((stage) => stage.title.trim()),
        })),
    });
    if (saved) onDone();
  };

  return (
    <form
      id="campaign-form"
      onSubmit={(event) => void submit(event)}
      noValidate
      className="grid gap-4"
    >
      <Field label={t('quests.form.title')} htmlFor="campaign-title" error={error ?? undefined}>
        <Input
          id="campaign-title"
          maxLength={120}
          autoComplete="off"
          value={title}
          onChange={(event) => {
            setTitle(event.target.value);
            setError(null);
          }}
        />
      </Field>
      <Field label={t('quests.form.description')} htmlFor="campaign-description">
        <Textarea
          id="campaign-description"
          rows={2}
          maxLength={2000}
          value={description}
          onChange={(event) => setDescription(event.target.value)}
        />
      </Field>
      <div className="grid grid-cols-2 gap-x-3 gap-y-4 sm:gap-x-4">
        <Field label={t('campaigns.form.cover')} htmlFor="campaign-cover">
          <Select
            id="campaign-cover"
            value={cover}
            onChange={(event) => setCover(event.target.value)}
          >
            {CAMPAIGN_COVERS.map((id) => (
              <option key={id} value={id}>
                {t(`campaigns.cover.${id}`)}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={t('quests.form.goal')} htmlFor="campaign-goal">
          <Select
            id="campaign-goal"
            value={goalId}
            onChange={(event) => setGoalId(event.target.value)}
          >
            <option value="">{t('common.none')}</option>
            {goals.map((goal) => (
              <option key={goal.id} value={goal.id}>
                {goal.title}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={t('goals.form.xp')} htmlFor="campaign-xp">
          <Input
            id="campaign-xp"
            type="number"
            inputMode="numeric"
            min={0}
            max={20000}
            value={xpReward}
            onChange={(event) => setXpReward(event.target.value)}
          />
        </Field>
        <Field label="System Credits" htmlFor="campaign-credits">
          <Input
            id="campaign-credits"
            type="number"
            inputMode="numeric"
            min={0}
            max={5000}
            value={creditReward}
            onChange={(event) => setCreditReward(event.target.value)}
          />
        </Field>
      </div>
      <Field label={t('quests.form.deadline')} htmlFor="campaign-deadline">
        <Input
          id="campaign-deadline"
          type="datetime-local"
          value={deadline}
          onChange={(event) => setDeadline(event.target.value)}
        />
      </Field>

      <fieldset className="grid gap-3">
        <legend className="mb-1.5 text-sm text-muted">{t('campaigns.form.structure')}</legend>
        {chapters.map((chapter, chapterIndex) => (
          <div key={chapter.id} className="rounded-[var(--sys-radius)] border border-line p-3">
            <div className="flex items-center gap-2">
              <Input
                aria-label={t('campaigns.form.chapterLabel', { number: chapterIndex + 1 })}
                className="font-medium"
                maxLength={120}
                value={chapter.title}
                onChange={(event) =>
                  patchChapter(chapter.id, (item) => ({ ...item, title: event.target.value }))
                }
              />
              <Button
                variant="ghost"
                size="icon"
                aria-label={t('campaigns.form.removeChapter', { number: chapterIndex + 1 })}
                onClick={() =>
                  setChapters((current) => current.filter((item) => item.id !== chapter.id))
                }
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </Button>
            </div>
            <ul className="mt-2 flex flex-col gap-2 pl-4">
              {chapter.stages.map((stage, stageIndex) => (
                <li key={stage.id} className="flex items-center gap-2">
                  <Input
                    aria-label={t('campaigns.form.stageLabel', {
                      chapter: chapterIndex + 1,
                      number: stageIndex + 1,
                    })}
                    maxLength={160}
                    value={stage.title}
                    onChange={(event) =>
                      patchChapter(chapter.id, (item) => ({
                        ...item,
                        stages: item.stages.map((other) =>
                          other.id === stage.id ? { ...other, title: event.target.value } : other,
                        ),
                      }))
                    }
                  />
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={t('campaigns.form.removeStage', {
                      chapter: chapterIndex + 1,
                      number: stageIndex + 1,
                    })}
                    onClick={() =>
                      patchChapter(chapter.id, (item) => ({
                        ...item,
                        stages: item.stages.filter((other) => other.id !== stage.id),
                      }))
                    }
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                  </Button>
                </li>
              ))}
            </ul>
            <Button
              variant="ghost"
              size="sm"
              className="ml-2 mt-1"
              disabled={chapter.stages.length >= 40}
              onClick={() =>
                patchChapter(chapter.id, (item) => ({
                  ...item,
                  stages: [
                    ...item.stages,
                    { id: crypto.randomUUID(), title: '', description: '', done: false },
                  ],
                }))
              }
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              {t('campaigns.form.addStage')}
            </Button>
          </div>
        ))}
        <div>
          <Button
            size="sm"
            disabled={chapters.length >= 30}
            onClick={() =>
              setChapters((current) => [
                ...current,
                {
                  id: crypto.randomUUID(),
                  title: t('campaigns.form.chapterDefault', { number: current.length + 1 }),
                  stages: [],
                },
              ])
            }
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            {t('campaigns.form.addChapter')}
          </Button>
        </div>
      </fieldset>
    </form>
  );
}

export function CampaignEditor() {
  const { t } = useTranslation();
  const editor = useUi((state) => state.campaignEditor);
  const close = useUi((state) => state.closeCampaignEditor);
  const campaign = useCampaigns().find((item) => item.id === editor?.campaignId);

  return (
    <Dialog
      open={editor !== null && campaign !== undefined}
      onOpenChange={(open) => !open && close()}
      title={t('campaigns.editTitle')}
      size="lg"
      footer={
        <>
          <Button variant="ghost" onClick={close}>
            {t('common.cancel')}
          </Button>
          <Button variant="primary" type="submit" form="campaign-form">
            {t('common.save')}
          </Button>
        </>
      }
    >
      {campaign && <CampaignForm key={campaign.id} campaign={campaign} onDone={close} />}
    </Dialog>
  );
}
