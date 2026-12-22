import { blankProject, PROJECT_STATUSES, projectInputSchema, type Project } from '@system/core';
import { X } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import { useActions } from '@/data/actions';
import { useGoals, useProjects, useSkills } from '@/data/queries';
import { useUi } from '@/data/ui-store';
import { Button } from '@/ui/Button';
import { Dialog } from '@/ui/Dialog';
import { Field, Input, Select, Textarea } from '@/ui/Field';

function ProjectForm({ project, onDone }: { project: Project | undefined; onDone: () => void }) {
  const { t } = useTranslation();
  const actions = useActions();
  const navigate = useNavigate();
  const skills = useSkills();
  const goals = useGoals().filter((goal) => goal.status !== 'archived');
  const [values, setValues] = useState(() => ({
    ...blankProject(''),
    ...(project
      ? {
          name: project.name,
          description: project.description,
          status: project.status,
          repoUrl: project.repoUrl,
          version: project.version,
          goalId: project.goalId,
          skillIds: project.skillIds,
        }
      : {}),
  }));
  const [errors, setErrors] = useState<{ name?: string; repoUrl?: string }>({});
  const set = (patch: Partial<typeof values>): void => {
    setValues((current) => ({ ...current, ...patch }));
    setErrors({});
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const candidate = {
      ...values,
      notes: project?.notes ?? '',
      milestones: project?.milestones ?? [],
      releaseChecklist: project?.releaseChecklist ?? [],
    };
    const parsed = projectInputSchema.safeParse(candidate);
    if (!parsed.success) {
      const fields = new Set(parsed.error.issues.map((issue) => issue.path[0]));
      return setErrors({
        ...(fields.has('name') ? { name: t('projects.form.nameRequired') } : {}),
        ...(fields.has('repoUrl') ? { repoUrl: t('projects.form.repoInvalid') } : {}),
      });
    }
    if (project) {
      const { name, description, status, repoUrl, version, goalId, skillIds } = parsed.data;
      if (
        await actions.updateProject(project.id, {
          name,
          description,
          status,
          repoUrl,
          version,
          goalId,
          skillIds,
        })
      ) {
        onDone();
      }
      return;
    }
    const created = await actions.createProject(parsed.data);
    if (created) {
      onDone();
      await navigate(`/projects/${created.id}`);
    }
  };

  return (
    <form
      id="project-form"
      onSubmit={(event) => void submit(event)}
      noValidate
      className="grid gap-4"
    >
      <Field label={t('projects.form.name')} htmlFor="project-name" error={errors.name}>
        <Input
          id="project-name"
          autoFocus
          autoComplete="off"
          maxLength={80}
          value={values.name}
          onChange={(event) => set({ name: event.target.value })}
        />
      </Field>
      <Field label={t('projects.form.description')} htmlFor="project-description">
        <Textarea
          id="project-description"
          rows={2}
          maxLength={2000}
          value={values.description}
          onChange={(event) => set({ description: event.target.value })}
        />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t('projects.form.status')} htmlFor="project-status">
          <Select
            id="project-status"
            value={values.status}
            onChange={(event) => set({ status: event.target.value as Project['status'] })}
          >
            {PROJECT_STATUSES.map((status) => (
              <option key={status} value={status}>
                {t(`projects.status.${status}`)}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={t('projects.form.version')} htmlFor="project-version">
          <Input
            id="project-version"
            maxLength={40}
            placeholder="0.1.0"
            value={values.version}
            onChange={(event) => set({ version: event.target.value })}
          />
        </Field>
      </div>
      <Field
        label={t('projects.form.repo')}
        htmlFor="project-repo"
        hint={t('projects.form.repoHint')}
        error={errors.repoUrl}
      >
        <Input
          id="project-repo"
          type="url"
          inputMode="url"
          maxLength={200}
          placeholder="https://github.com/owner/repo"
          value={values.repoUrl}
          onChange={(event) => set({ repoUrl: event.target.value })}
        />
      </Field>
      {goals.length > 0 && (
        <Field label={t('quests.form.goal')} htmlFor="project-goal">
          <Select
            id="project-goal"
            value={values.goalId ?? ''}
            onChange={(event) => set({ goalId: event.target.value || null })}
          >
            <option value="">{t('common.none')}</option>
            {goals.map((goal) => (
              <option key={goal.id} value={goal.id}>
                {goal.title}
              </option>
            ))}
          </Select>
        </Field>
      )}
      {skills.length > 0 && (
        <Field
          label={t('projects.form.skills')}
          htmlFor="project-skills"
          hint={t('projects.form.skillsHint')}
        >
          {values.skillIds.length > 0 && (
            <ul className="flex flex-wrap gap-1.5">
              {values.skillIds.map((id) => {
                const skill = skills.find((item) => item.id === id);
                if (!skill) return null;
                return (
                  <li
                    key={id}
                    className="inline-flex items-center gap-1 rounded-full border border-accent/50 py-0.5 pl-3 pr-1 text-sm"
                  >
                    {skill.name}
                    <button
                      type="button"
                      className="inline-flex h-7 w-7 items-center justify-center rounded-full text-muted hover:text-fg"
                      aria-label={t('quests.form.removeSkill', { name: skill.name })}
                      onClick={() =>
                        set({ skillIds: values.skillIds.filter((item) => item !== id) })
                      }
                    >
                      <X className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
          <Select
            id="project-skills"
            value=""
            disabled={values.skillIds.length >= 8}
            onChange={(event) => {
              if (event.target.value) set({ skillIds: [...values.skillIds, event.target.value] });
            }}
          >
            <option value="">{t('quests.form.addSkill')}</option>
            {skills
              .filter((skill) => !values.skillIds.includes(skill.id))
              .sort((a, b) => a.name.localeCompare(b.name))
              .map((skill) => (
                <option key={skill.id} value={skill.id}>
                  {skill.name}
                </option>
              ))}
          </Select>
        </Field>
      )}
    </form>
  );
}

export function ProjectEditor() {
  const { t } = useTranslation();
  const editor = useUi((state) => state.projectEditor);
  const close = useUi((state) => state.closeProjectEditor);
  const project = useProjects().find((item) => item.id === editor?.projectId);
  return (
    <Dialog
      open={editor !== null}
      onOpenChange={(open) => !open && close()}
      title={t(project ? 'projects.editTitle' : 'projects.new')}
      footer={
        <>
          <Button variant="ghost" onClick={close}>
            {t('common.cancel')}
          </Button>
          <Button variant="primary" type="submit" form="project-form">
            {t(project ? 'common.save' : 'projects.create')}
          </Button>
        </>
      }
    >
      {editor && <ProjectForm key={editor.projectId ?? 'new'} project={project} onDone={close} />}
    </Dialog>
  );
}
