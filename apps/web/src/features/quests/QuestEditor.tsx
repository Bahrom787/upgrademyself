import {
  ATTRIBUTES,
  DIFFICULTIES,
  EDITABLE_STATUSES,
  PRIORITIES,
  QUEST_TYPES,
  questInputSchema,
  RECURRENCES,
  REWARD_RANGES,
  suggestCredits,
  suggestXp,
  type Quest,
  type QuestInput,
} from '@system/core';
import { Plus, Sparkles, X } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { useFieldArray, useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { useActions } from '@/data/actions';
import { fromLocalInput, toLocalInput } from '@/data/format';
import {
  useCampaigns,
  useClasses,
  useGoals,
  useBosses,
  useCosmetics,
  useProjects,
  useQuestTemplates,
  useQuests,
  useSkillViews,
} from '@/data/queries';
import { useUi, type QuestPreset } from '@/data/ui-store';
import { Button } from '@/ui/Button';
import { Dialog } from '@/ui/Dialog';
import { Field, Input, Select, Textarea } from '@/ui/Field';
import { categoryLabel, groupByCategory } from '@/features/skills/skill-view';

interface FormValues {
  title: string;
  description: string;
  category: string;
  type: QuestInput['type'];
  difficulty: QuestInput['difficulty'];
  priority: QuestInput['priority'];
  status: QuestInput['status'];
  xpReward: number;
  creditReward: number;
  attribute: string;
  classId: string;
  tags: string;
  notes: string;
  deadline: string;
  estimateMinutes: string;
  recurrence: QuestInput['recurrence'];
  skillIds: string[];
  goalId: string;
  campaignId: string;
  stageId: string;
  projectId: string;
  bossId: string;
  subtasks: { id: string; title: string; done: boolean }[];
}

function defaults(quest: Quest | undefined, preset: QuestPreset): FormValues {
  if (!quest && preset.template) {
    const form = preset.template;
    return {
      title: form.title,
      description: form.description,
      category: form.category,
      type: form.type,
      difficulty: form.difficulty,
      priority: form.priority,
      status: 'available',
      xpReward: form.xpReward,
      creditReward: form.creditReward,
      attribute: form.attribute ?? '',
      classId: form.classId ?? '',
      tags: form.tags.join(', '),
      notes: form.notes,
      deadline: '',
      estimateMinutes: form.estimateMinutes ? String(form.estimateMinutes) : '',
      recurrence: form.recurrence,
      skillIds: form.skillIds ?? [],
      goalId: form.goalId ?? '',
      campaignId: form.campaignId ?? '',
      stageId: form.stageId ?? '',
      projectId: form.projectId ?? '',
      bossId: form.bossId ?? '',
      subtasks: form.subtasks,
    };
  }
  if (!quest) {
    const xp = suggestXp('normal', null);
    return {
      title: preset.title ?? '',
      description: '',
      category: '',
      type: preset.projectId ? 'project' : 'side',
      difficulty: 'normal',
      priority: 'medium',
      status: 'available',
      xpReward: xp,
      creditReward: suggestCredits(xp),
      attribute: '',
      classId: '',
      tags: '',
      notes: '',
      deadline: '',
      estimateMinutes: '',
      recurrence: 'none',
      skillIds: preset.skillIds ?? [],
      goalId: preset.goalId ?? '',
      campaignId: preset.campaignId ?? '',
      stageId: preset.stageId ?? '',
      projectId: preset.projectId ?? '',
      bossId: preset.bossId ?? '',
      subtasks: [],
    };
  }
  return {
    title: quest.title,
    description: quest.description,
    category: quest.category,
    type: quest.type,
    difficulty: quest.difficulty,
    priority: quest.priority,
    status: quest.status === 'completed' ? 'available' : quest.status,
    xpReward: quest.xpReward,
    creditReward: quest.creditReward,
    attribute: quest.attribute ?? '',
    classId: quest.classId ?? '',
    tags: quest.tags.join(', '),
    notes: quest.notes,
    deadline: toLocalInput(quest.deadline),
    estimateMinutes: quest.estimateMinutes === null ? '' : String(quest.estimateMinutes),
    recurrence: quest.recurrence,
    skillIds: quest.skillIds ?? [],
    goalId: quest.goalId ?? '',
    campaignId: quest.campaignId ?? '',
    stageId: quest.stageId ?? '',
    projectId: quest.projectId ?? '',
    bossId: quest.bossId ?? '',
    subtasks: quest.subtasks,
  };
}

function parseEstimate(value: string): number | null {
  const minutes = Number.parseInt(value, 10);
  return Number.isFinite(minutes) && minutes > 0 ? minutes : null;
}

function toInput(values: FormValues): QuestInput {
  return {
    title: values.title,
    description: values.description,
    category: values.category,
    type: values.type,
    difficulty: values.difficulty,
    priority: values.priority,
    status: values.status,
    xpReward: Number.isFinite(values.xpReward) ? values.xpReward : -1,
    creditReward: Number.isFinite(values.creditReward) ? values.creditReward : -1,
    attribute: values.attribute || null,
    classId: values.classId || null,
    tags: [
      ...new Set(
        values.tags
          .split(',')
          .map((tag) => tag.trim().replace(/^#/, ''))
          .filter(Boolean),
      ),
    ],
    notes: values.notes,
    deadline: fromLocalInput(values.deadline),
    estimateMinutes: parseEstimate(values.estimateMinutes),
    recurrence: values.recurrence,
    skillIds: values.skillIds,
    goalId: values.goalId || null,
    campaignId: values.campaignId || null,
    stageId: (values.campaignId && values.stageId) || null,
    projectId: values.projectId || null,
    bossId: values.bossId || null,
    subtasks: values.subtasks
      .map((subtask) => ({ ...subtask, title: subtask.title.trim() }))
      .filter((subtask) => subtask.title.length > 0),
  };
}

function QuestForm({
  quest,
  preset,
  onDone,
}: {
  quest: Quest | undefined;
  preset: QuestPreset;
  onDone: () => void;
}) {
  const { t } = useTranslation();
  const actions = useActions();
  const classes = useClasses();
  const skillViews = useSkillViews();
  const goals = useGoals().filter((goal) => goal.status !== 'archived');
  const campaigns = useCampaigns().filter((campaign) => campaign.status !== 'archived');
  const projects = useProjects().filter((project) => project.status !== 'archived');
  const bosses = useBosses().filter((boss) => boss.defeatedAt === null);
  const isEdit = quest !== undefined;
  // A template brings its own rewards; they are not recalculated behind the user's back.
  const rewardTouched = useRef(isEdit || preset.template !== undefined);
  const templates = useQuestTemplates();
  const { templateSlots } = useCosmetics();

  const {
    register,
    control,
    handleSubmit,
    setValue,
    setError,
    watch,
    getValues,
    formState: { errors },
  } = useForm<FormValues>({ defaultValues: defaults(quest, preset) });
  const subtasks = useFieldArray({ control, name: 'subtasks' });

  const campaignId = watch('campaignId');
  const campaign = campaigns.find((item) => item.id === campaignId);
  const skillIds = watch('skillIds');
  const linkedSkills = skillIds.flatMap(
    (id) => skillViews.find((view) => view.skill.id === id) ?? [],
  );
  const difficulty = watch('difficulty');
  const estimate = watch('estimateMinutes');
  const range = REWARD_RANGES[difficulty];

  const applySuggestion = (): void => {
    const xp = suggestXp(getValues('difficulty'), parseEstimate(getValues('estimateMinutes')));
    setValue('xpReward', xp);
    setValue('creditReward', suggestCredits(xp));
  };

  // While creating, rewards follow difficulty and estimate until the user edits them.
  useEffect(() => {
    if (rewardTouched.current) return;
    const xp = suggestXp(difficulty, parseEstimate(estimate));
    setValue('xpReward', xp);
    setValue('creditReward', suggestCredits(xp));
  }, [difficulty, estimate, setValue]);

  const submit = handleSubmit(async (values) => {
    const parsed = questInputSchema.safeParse(toInput(values));
    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        const field = issue.path[0];
        if (typeof field === 'string') {
          setError(field as keyof FormValues, { message: t('quests.form.invalid') });
        }
      }
      return;
    }
    const saved = isEdit
      ? await actions.updateQuest(quest.id, parsed.data)
      : await actions.createQuest(parsed.data);
    if (saved && !isEdit && preset.projectItemId) {
      await actions.updateProjectItem(preset.projectItemId, { questId: saved.id });
    }
    if (saved) onDone();
  });

  const markTouched = (): void => {
    rewardTouched.current = true;
  };

  return (
    <form
      id="quest-form"
      onSubmit={(event) => void submit(event)}
      noValidate
      className="grid gap-4"
    >
      <Field label={t('quests.form.title')} htmlFor="quest-title" error={errors.title?.message}>
        <Input
          id="quest-title"
          autoFocus
          autoComplete="off"
          maxLength={120}
          placeholder={t('quests.form.titlePlaceholder')}
          aria-invalid={errors.title ? true : undefined}
          {...register('title', {
            validate: (value) => value.trim().length > 0 || t('quests.form.titleRequired'),
          })}
        />
      </Field>

      <Field label={t('quests.form.description')} htmlFor="quest-description">
        <Textarea id="quest-description" maxLength={2000} rows={2} {...register('description')} />
      </Field>

      <div className="grid grid-cols-2 gap-x-3 gap-y-4 sm:gap-x-4">
        <Field label={t('quests.form.type')} htmlFor="quest-type">
          <Select
            id="quest-type"
            {...register('type', {
              onChange: (event: { target: { value: string } }) => {
                if (isEdit) return;
                const type = event.target.value;
                setValue(
                  'recurrence',
                  type === 'daily' || type === 'weekly' || type === 'monthly' ? type : 'none',
                );
              },
            })}
          >
            {QUEST_TYPES.map((type) => (
              <option key={type} value={type}>
                {t(`quest.type.${type}`)}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={t('quests.form.recurrence')} htmlFor="quest-recurrence">
          <Select id="quest-recurrence" {...register('recurrence')}>
            {RECURRENCES.map((recurrence) => (
              <option key={recurrence} value={recurrence}>
                {t(`quest.recurrence.${recurrence}`)}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={t('quests.form.difficulty')} htmlFor="quest-difficulty">
          <Select id="quest-difficulty" {...register('difficulty')}>
            {DIFFICULTIES.map((item) => (
              <option key={item} value={item}>
                {t(`quest.difficulty.${item}`)}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={t('quests.form.priority')} htmlFor="quest-priority">
          <Select id="quest-priority" {...register('priority')}>
            {PRIORITIES.map((item) => (
              <option key={item} value={item}>
                {t(`quest.priority.${item}`)}
              </option>
            ))}
          </Select>
        </Field>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t('quests.form.estimate')} htmlFor="quest-estimate">
          <Input
            id="quest-estimate"
            type="number"
            inputMode="numeric"
            min={1}
            max={1440}
            placeholder="60"
            {...register('estimateMinutes')}
          />
        </Field>
        <Field label={t('quests.form.deadline')} htmlFor="quest-deadline">
          <Input id="quest-deadline" type="datetime-local" {...register('deadline')} />
        </Field>
      </div>

      <fieldset className="rounded-[var(--sys-radius)] border border-line p-3">
        <legend className="px-1 text-sm text-muted">{t('quests.form.reward')}</legend>
        <div className="grid grid-cols-2 gap-3">
          <Field
            label="XP"
            htmlFor="quest-xp"
            error={errors.xpReward?.message}
            hint={t('quests.form.rewardRange', { min: range.min, max: range.max })}
          >
            <Input
              id="quest-xp"
              type="number"
              inputMode="numeric"
              min={0}
              max={5000}
              aria-invalid={errors.xpReward ? true : undefined}
              {...register('xpReward', { valueAsNumber: true, onChange: markTouched })}
            />
          </Field>
          <Field
            label="System Credits"
            htmlFor="quest-credits"
            error={errors.creditReward?.message}
          >
            <Input
              id="quest-credits"
              type="number"
              inputMode="numeric"
              min={0}
              max={1000}
              aria-invalid={errors.creditReward ? true : undefined}
              {...register('creditReward', { valueAsNumber: true, onChange: markTouched })}
            />
          </Field>
        </div>
        <Button variant="ghost" size="sm" className="mt-2 -ml-2" onClick={applySuggestion}>
          <Sparkles className="h-4 w-4" aria-hidden="true" />
          {t('quests.form.suggestReward')}
        </Button>
      </fieldset>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t('quests.form.category')} htmlFor="quest-category">
          <Input id="quest-category" maxLength={40} placeholder="SAT" {...register('category')} />
        </Field>
        <Field label={t('quests.form.status')} htmlFor="quest-status">
          <Select
            id="quest-status"
            disabled={quest?.status === 'completed'}
            {...register('status')}
          >
            {EDITABLE_STATUSES.map((status) => (
              <option key={status} value={status}>
                {t(`quest.status.${status}`)}
              </option>
            ))}
          </Select>
        </Field>
        <Field
          label={t('quests.form.attribute')}
          htmlFor="quest-attribute"
          hint={t('quests.form.attributeHint')}
        >
          <Select id="quest-attribute" {...register('attribute')}>
            <option value="">{t('common.none')}</option>
            {ATTRIBUTES.map((attribute) => (
              <option key={attribute} value={attribute}>
                {t(`attribute.${attribute}`)}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={t('quests.form.class')} htmlFor="quest-class">
          <Select id="quest-class" {...register('classId')}>
            <option value="">{t('common.none')}</option>
            {classes.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </Select>
        </Field>
      </div>

      {skillViews.length > 0 && (
        <Field
          label={t('quests.form.skills')}
          htmlFor="quest-skills"
          hint={t('quests.form.skillsHint')}
        >
          {linkedSkills.length > 0 && (
            <ul className="flex flex-wrap gap-1.5" data-testid="quest-skills">
              {linkedSkills.map((view) => (
                <li
                  key={view.skill.id}
                  className="inline-flex items-center gap-1 rounded-full border border-accent/50 py-0.5 pl-3 pr-1 text-sm"
                >
                  {view.skill.name}
                  <button
                    type="button"
                    className="inline-flex h-7 w-7 items-center justify-center rounded-full text-muted hover:text-fg"
                    aria-label={t('quests.form.removeSkill', { name: view.skill.name })}
                    onClick={() =>
                      setValue(
                        'skillIds',
                        skillIds.filter((id) => id !== view.skill.id),
                      )
                    }
                  >
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          )}
          <Select
            id="quest-skills"
            value=""
            disabled={skillIds.length >= 8}
            onChange={(event) => {
              if (event.target.value) setValue('skillIds', [...skillIds, event.target.value]);
            }}
          >
            <option value="">{t('quests.form.addSkill')}</option>
            {groupByCategory(skillViews.filter((view) => !skillIds.includes(view.skill.id))).map(
              ([category, items]) => (
                <optgroup key={category} label={categoryLabel(category, t)}>
                  {items.map((view) => (
                    <option key={view.skill.id} value={view.skill.id}>
                      {view.skill.name}
                    </option>
                  ))}
                </optgroup>
              ),
            )}
          </Select>
        </Field>
      )}

      {(goals.length > 0 || campaigns.length > 0 || projects.length > 0 || bosses.length > 0) && (
        <div className="grid gap-4 sm:grid-cols-2">
          {bosses.length > 0 && (
            <Field
              label={t('quests.form.boss')}
              htmlFor="quest-boss"
              hint={t('quests.form.bossHint')}
            >
              <Select id="quest-boss" {...register('bossId')}>
                <option value="">{t('common.none')}</option>
                {bosses.map((boss) => (
                  <option key={boss.id} value={boss.id}>
                    {boss.name}
                  </option>
                ))}
              </Select>
            </Field>
          )}
          {projects.length > 0 && (
            <Field label={t('quests.form.project')} htmlFor="quest-project">
              <Select id="quest-project" {...register('projectId')}>
                <option value="">{t('common.none')}</option>
                {projects.map((project) => (
                  <option key={project.id} value={project.id}>
                    {project.name}
                  </option>
                ))}
              </Select>
            </Field>
          )}
          {goals.length > 0 && (
            <Field label={t('quests.form.goal')} htmlFor="quest-goal" className="sm:col-span-2">
              <Select id="quest-goal" {...register('goalId')}>
                <option value="">{t('common.none')}</option>
                {goals.map((goal) => (
                  <option key={goal.id} value={goal.id}>
                    {goal.title}
                  </option>
                ))}
              </Select>
            </Field>
          )}
          {campaigns.length > 0 && (
            <>
              <Field label={t('quests.form.campaign')} htmlFor="quest-campaign">
                <Select
                  id="quest-campaign"
                  {...register('campaignId', { onChange: () => setValue('stageId', '') })}
                >
                  <option value="">{t('common.none')}</option>
                  {campaigns.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.title}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label={t('quests.form.stage')} htmlFor="quest-stage">
                <Select id="quest-stage" disabled={!campaign} {...register('stageId')}>
                  <option value="">{t('common.none')}</option>
                  {campaign?.chapters.map((chapter) => (
                    <optgroup key={chapter.id} label={chapter.title}>
                      {chapter.stages.map((stage) => (
                        <option key={stage.id} value={stage.id}>
                          {stage.title}
                        </option>
                      ))}
                    </optgroup>
                  ))}
                </Select>
              </Field>
            </>
          )}
        </div>
      )}

      <fieldset>
        <legend className="mb-1.5 text-sm text-muted">{t('quests.form.subtasks')}</legend>
        <ul className="flex flex-col gap-2">
          {subtasks.fields.map((subtask, index) => (
            <li key={subtask.id} className="flex items-center gap-2">
              <Input
                aria-label={t('quests.form.subtaskLabel', { number: index + 1 })}
                maxLength={160}
                {...register(`subtasks.${index}.title`)}
              />
              <Button
                variant="ghost"
                size="icon"
                aria-label={t('quests.form.removeSubtask', { number: index + 1 })}
                onClick={() => subtasks.remove(index)}
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </Button>
            </li>
          ))}
        </ul>
        <Button
          variant="ghost"
          size="sm"
          className="mt-1 -ml-2"
          disabled={subtasks.fields.length >= 50}
          onClick={() => subtasks.append({ id: crypto.randomUUID(), title: '', done: false })}
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          {t('quests.form.addSubtask')}
        </Button>
      </fieldset>

      <Field
        label={t('quests.form.tags')}
        htmlFor="quest-tags"
        hint={t('quests.form.tagsHint')}
        error={errors.tags?.message}
      >
        <Input id="quest-tags" placeholder="math, sat" {...register('tags')} />
      </Field>

      <Field label={t('quests.form.notes')} htmlFor="quest-notes">
        <Textarea id="quest-notes" maxLength={5000} rows={2} {...register('notes')} />
      </Field>

      {templateSlots > 0 && (
        <div className="flex flex-wrap items-center gap-3 border-t border-line pt-4">
          <Button
            size="sm"
            disabled={templates.length >= templateSlots}
            onClick={() => {
              const parsed = questInputSchema.safeParse(toInput(getValues()));
              if (!parsed.success) {
                setError('title', { message: t('quests.form.invalid') });
                return;
              }
              void actions.saveQuestTemplate(parsed.data.title, parsed.data);
            }}
          >
            {t('templates.saveAs')}
          </Button>
          <span className="text-sm tabular-nums text-muted">
            {t('templates.slots', { used: templates.length, total: templateSlots })}
          </span>
        </div>
      )}
    </form>
  );
}

/** Global create/edit quest window, opened from anywhere through the UI store. */
export function QuestEditor() {
  const { t } = useTranslation();
  const editor = useUi((state) => state.questEditor);
  const close = useUi((state) => state.closeQuestEditor);
  const quests = useQuests();
  const quest = editor?.questId ? quests.find((item) => item.id === editor.questId) : undefined;
  const isEdit = quest !== undefined;

  return (
    <Dialog
      open={editor !== null}
      onOpenChange={(open) => !open && close()}
      title={t(isEdit ? 'quests.editTitle' : 'quests.new')}
      size="md"
      footer={
        <>
          <Button variant="ghost" onClick={close}>
            {t('common.cancel')}
          </Button>
          <Button variant="primary" type="submit" form="quest-form">
            {t(isEdit ? 'common.save' : 'quests.create')}
          </Button>
        </>
      }
    >
      {editor && (
        <QuestForm
          key={editor.questId ?? 'new'}
          quest={quest}
          preset={editor.preset}
          onDone={close}
        />
      )}
    </Dialog>
  );
}
