import { GOAL_AREAS, GOAL_HORIZONS, PRIORITIES, type Goal, type GoalInput } from '@system/core';
import { Plus, X } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { useActions } from '@/data/actions';
import { fromLocalInput, toLocalInput } from '@/data/format';
import { useGoals } from '@/data/queries';
import { useUi } from '@/data/ui-store';
import { Button } from '@/ui/Button';
import { Dialog } from '@/ui/Dialog';
import { Field, Input, Select, Textarea } from '@/ui/Field';

function GoalForm({ goal, onDone }: { goal: Goal | undefined; onDone: () => void }) {
  const { t } = useTranslation();
  const actions = useActions();
  const others = useGoals().filter((item) => item.id !== goal?.id && item.status !== 'archived');

  const [values, setValues] = useState({
    title: goal?.title ?? '',
    description: goal?.description ?? '',
    horizon: goal?.horizon ?? ('monthly' as GoalInput['horizon']),
    area: goal?.area ?? ('learning' as GoalInput['area']),
    priority: goal?.priority ?? ('medium' as GoalInput['priority']),
    metric: goal?.metric ?? '',
    deadline: toLocalInput(goal?.deadline ?? null),
    parentId: goal?.parentId ?? '',
    xpReward: String(goal?.xpReward ?? 500),
    creditReward: String(goal?.creditReward ?? 100),
    result: goal?.result ?? '',
  });
  const [milestones, setMilestones] = useState(goal?.milestones ?? []);
  const [error, setError] = useState<string | null>(null);
  const set = (patch: Partial<typeof values>) => setValues((current) => ({ ...current, ...patch }));

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!values.title.trim()) return setError(t('goals.form.titleRequired'));
    const xpReward = Number.parseInt(values.xpReward, 10);
    const creditReward = Number.parseInt(values.creditReward, 10);
    if (!(xpReward >= 0 && xpReward <= 5000 && creditReward >= 0 && creditReward <= 1000)) {
      return setError(t('goals.form.rewardInvalid'));
    }
    const input: GoalInput = {
      title: values.title,
      description: values.description,
      horizon: values.horizon,
      area: values.area,
      priority: values.priority,
      metric: values.metric,
      deadline: fromLocalInput(values.deadline),
      parentId: values.parentId || null,
      milestones: milestones
        .map((item) => ({ ...item, title: item.title.trim() }))
        .filter((item) => item.title),
      xpReward,
      creditReward,
      result: values.result,
    };
    const saved = goal ? await actions.updateGoal(goal.id, input) : await actions.createGoal(input);
    if (saved && saved !== 'cycle') onDone();
  };

  return (
    <form id="goal-form" onSubmit={(event) => void submit(event)} noValidate className="grid gap-4">
      <Field label={t('goals.form.title')} htmlFor="goal-title" error={error ?? undefined}>
        <Input
          id="goal-title"
          autoFocus
          autoComplete="off"
          maxLength={120}
          value={values.title}
          aria-invalid={error ? true : undefined}
          onChange={(event) => {
            set({ title: event.target.value });
            setError(null);
          }}
        />
      </Field>
      <Field label={t('goals.form.metric')} htmlFor="goal-metric" hint={t('goals.form.metricHint')}>
        <Input
          id="goal-metric"
          maxLength={300}
          value={values.metric}
          onChange={(event) => set({ metric: event.target.value })}
        />
      </Field>
      <Field label={t('quests.form.description')} htmlFor="goal-description">
        <Textarea
          id="goal-description"
          rows={2}
          maxLength={2000}
          value={values.description}
          onChange={(event) => set({ description: event.target.value })}
        />
      </Field>
      <div className="grid grid-cols-2 gap-x-3 gap-y-4 sm:gap-x-4">
        <Field label={t('goals.form.horizon')} htmlFor="goal-horizon">
          <Select
            id="goal-horizon"
            value={values.horizon}
            onChange={(event) => set({ horizon: event.target.value as GoalInput['horizon'] })}
          >
            {GOAL_HORIZONS.map((item) => (
              <option key={item} value={item}>
                {t(`goals.horizon.${item}`)}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={t('goals.form.area')} htmlFor="goal-area">
          <Select
            id="goal-area"
            value={values.area}
            onChange={(event) => set({ area: event.target.value as GoalInput['area'] })}
          >
            {GOAL_AREAS.map((item) => (
              <option key={item} value={item}>
                {t(`goals.area.${item}`)}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={t('quests.form.priority')} htmlFor="goal-priority">
          <Select
            id="goal-priority"
            value={values.priority}
            onChange={(event) => set({ priority: event.target.value as GoalInput['priority'] })}
          >
            {PRIORITIES.map((item) => (
              <option key={item} value={item}>
                {t(`quest.priority.${item}`)}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={t('goals.form.parent')} htmlFor="goal-parent">
          <Select
            id="goal-parent"
            value={values.parentId}
            onChange={(event) => set({ parentId: event.target.value })}
          >
            <option value="">{t('common.none')}</option>
            {others.map((item) => (
              <option key={item.id} value={item.id}>
                {item.title}
              </option>
            ))}
          </Select>
        </Field>
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label={t('quests.form.deadline')} htmlFor="goal-deadline">
          <Input
            id="goal-deadline"
            type="datetime-local"
            value={values.deadline}
            onChange={(event) => set({ deadline: event.target.value })}
          />
        </Field>
        <Field label={t('goals.form.xp')} htmlFor="goal-xp">
          <Input
            id="goal-xp"
            type="number"
            inputMode="numeric"
            min={0}
            max={5000}
            value={values.xpReward}
            onChange={(event) => set({ xpReward: event.target.value })}
          />
        </Field>
        <Field label="System Credits" htmlFor="goal-credits">
          <Input
            id="goal-credits"
            type="number"
            inputMode="numeric"
            min={0}
            max={1000}
            value={values.creditReward}
            onChange={(event) => set({ creditReward: event.target.value })}
          />
        </Field>
      </div>

      <fieldset>
        <legend className="mb-1.5 text-sm text-muted">{t('goals.form.milestones')}</legend>
        <ul className="flex flex-col gap-2">
          {milestones.map((milestone, index) => (
            <li key={milestone.id} className="flex items-center gap-2">
              <Input
                aria-label={t('goals.form.milestoneLabel', { number: index + 1 })}
                maxLength={160}
                value={milestone.title}
                onChange={(event) =>
                  setMilestones((current) =>
                    current.map((item) =>
                      item.id === milestone.id ? { ...item, title: event.target.value } : item,
                    ),
                  )
                }
              />
              <Button
                variant="ghost"
                size="icon"
                aria-label={t('goals.form.removeMilestone', { number: index + 1 })}
                onClick={() =>
                  setMilestones((current) => current.filter((item) => item.id !== milestone.id))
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
          className="mt-1 -ml-2"
          disabled={milestones.length >= 50}
          onClick={() =>
            setMilestones((current) => [
              ...current,
              { id: crypto.randomUUID(), title: '', done: false },
            ])
          }
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          {t('goals.form.addMilestone')}
        </Button>
      </fieldset>

      {goal && (
        <Field
          label={t('goals.form.result')}
          htmlFor="goal-result"
          hint={t('goals.form.resultHint')}
        >
          <Textarea
            id="goal-result"
            rows={2}
            maxLength={1000}
            value={values.result}
            onChange={(event) => set({ result: event.target.value })}
          />
        </Field>
      )}
    </form>
  );
}

export function GoalEditor() {
  const { t } = useTranslation();
  const editor = useUi((state) => state.goalEditor);
  const close = useUi((state) => state.closeGoalEditor);
  const goals = useGoals();
  const goal = editor?.goalId ? goals.find((item) => item.id === editor.goalId) : undefined;

  return (
    <Dialog
      open={editor !== null}
      onOpenChange={(open) => !open && close()}
      title={t(goal ? 'goals.editTitle' : 'goals.new')}
      footer={
        <>
          <Button variant="ghost" onClick={close}>
            {t('common.cancel')}
          </Button>
          <Button variant="primary" type="submit" form="goal-form">
            {t(goal ? 'common.save' : 'goals.create')}
          </Button>
        </>
      }
    >
      {editor && <GoalForm key={editor.goalId ?? 'new'} goal={goal} onDone={close} />}
    </Dialog>
  );
}
