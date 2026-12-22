import { SKILL_CATEGORIES, type Skill, type SkillInput } from '@system/core';
import { useMemo, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { useActions } from '@/data/actions';
import { useClasses, useSkills } from '@/data/queries';
import { useUi } from '@/data/ui-store';
import { Button } from '@/ui/Button';
import { Dialog } from '@/ui/Dialog';
import { Field, Input, Select, Textarea } from '@/ui/Field';
import { categoryFromLabel, categoryLabel } from './skill-view';

const NODE_GAP_Y = 96;

/** New skills land under the lowest skill of their category, or under everything. */
function nextPosition(skills: readonly Skill[], category: string): { x: number; y: number } {
  if (skills.length === 0) return { x: 0, y: 0 };
  const peers = skills.filter((skill) => skill.category === category);
  const pool = peers.length > 0 ? peers : skills;
  const lowest = pool.reduce((a, b) => (b.position.y > a.position.y ? b : a));
  return {
    x: peers.length > 0 ? lowest.position.x : 0,
    y: Math.max(...skills.map((skill) => skill.position.y)) + NODE_GAP_Y,
  };
}

function SkillForm({ skill, onDone }: { skill: Skill | undefined; onDone: () => void }) {
  const { t } = useTranslation();
  const actions = useActions();
  const skills = useSkills();
  const classes = useClasses();
  const others = useMemo(
    () =>
      skills.filter((item) => item.id !== skill?.id).sort((a, b) => a.name.localeCompare(b.name)),
    [skills, skill?.id],
  );
  const customCategories = useMemo(
    () =>
      [...new Set(skills.map((item) => item.category))].filter(
        (category) => !(SKILL_CATEGORIES as readonly string[]).includes(category),
      ),
    [skills],
  );

  const [name, setName] = useState(skill?.name ?? '');
  const [description, setDescription] = useState(skill?.description ?? '');
  const [category, setCategory] = useState(
    categoryLabel(skill?.category ?? SKILL_CATEGORIES[0], t),
  );
  const [classId, setClassId] = useState(skill?.classId ?? '');
  const [parentId, setParentId] = useState(skill?.parentId ?? '');
  const [prerequisiteIds, setPrerequisiteIds] = useState<string[]>(skill?.prerequisiteIds ?? []);
  const [filter, setFilter] = useState('');
  const [error, setError] = useState<string | null>(null);

  const visible = others.filter((item) =>
    item.name.toLowerCase().includes(filter.trim().toLowerCase()),
  );

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!name.trim()) return setError(t('skills.form.nameRequired'));
    if (!category.trim()) return setError(t('skills.form.categoryRequired'));
    const categoryId = categoryFromLabel(category, t);
    const input: Omit<SkillInput, 'position'> = {
      name,
      description,
      category: categoryId,
      classId: classId || null,
      parentId: parentId || null,
      prerequisiteIds,
    };
    const saved = skill
      ? await actions.updateSkill(skill.id, input)
      : await actions.createSkill({ ...input, position: nextPosition(skills, categoryId) });
    if (saved && saved !== 'cycle') onDone();
  };

  return (
    <form
      id="skill-form"
      onSubmit={(event) => void submit(event)}
      noValidate
      className="grid gap-4"
    >
      <Field label={t('skills.form.name')} htmlFor="skill-name" error={error ?? undefined}>
        <Input
          id="skill-name"
          autoFocus
          autoComplete="off"
          maxLength={60}
          value={name}
          aria-invalid={error ? true : undefined}
          onChange={(event) => {
            setName(event.target.value);
            setError(null);
          }}
        />
      </Field>
      <Field label={t('skills.form.description')} htmlFor="skill-description">
        <Textarea
          id="skill-description"
          rows={2}
          maxLength={500}
          value={description}
          onChange={(event) => setDescription(event.target.value)}
        />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field
          label={t('skills.form.category')}
          htmlFor="skill-category"
          hint={t('skills.form.categoryHint')}
        >
          <Input
            id="skill-category"
            list="skill-categories"
            maxLength={40}
            autoComplete="off"
            value={category}
            onChange={(event) => setCategory(event.target.value)}
          />
          <datalist id="skill-categories">
            {SKILL_CATEGORIES.map((id) => (
              <option key={id} value={t(`skills.category.${id}`)} />
            ))}
            {customCategories.map((item) => (
              <option key={item} value={item} />
            ))}
          </datalist>
        </Field>
        <Field label={t('quests.form.class')} htmlFor="skill-class">
          <Select
            id="skill-class"
            value={classId}
            onChange={(event) => setClassId(event.target.value)}
          >
            <option value="">{t('common.none')}</option>
            {classes.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </Select>
        </Field>
      </div>
      <Field
        label={t('skills.form.parent')}
        htmlFor="skill-parent"
        hint={t('skills.form.parentHint')}
      >
        <Select
          id="skill-parent"
          value={parentId}
          onChange={(event) => setParentId(event.target.value)}
        >
          <option value="">{t('common.none')}</option>
          {others.map((item) => (
            <option key={item.id} value={item.id}>
              {item.name}
            </option>
          ))}
        </Select>
      </Field>

      <fieldset>
        <legend className="mb-1 text-sm text-muted">{t('skills.form.prerequisites')}</legend>
        <p className="mb-2 text-sm text-muted">{t('skills.form.prerequisitesHint')}</p>
        {others.length === 0 ? (
          <p className="text-sm text-muted">{t('skills.form.noOtherSkills')}</p>
        ) : (
          <>
            {others.length > 8 && (
              <Input
                type="search"
                className="mb-2 h-9"
                placeholder={t('skills.search')}
                aria-label={t('skills.search')}
                value={filter}
                onChange={(event) => setFilter(event.target.value)}
              />
            )}
            <ul className="grid max-h-44 gap-x-4 overflow-y-auto rounded-lg border border-line p-2 sm:grid-cols-2">
              {visible.map((item) => (
                <li key={item.id}>
                  <label className="flex min-h-8 cursor-pointer items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      className="h-4 w-4 shrink-0 accent-[var(--sys-primary)]"
                      checked={prerequisiteIds.includes(item.id)}
                      onChange={(event) =>
                        setPrerequisiteIds((current) =>
                          event.target.checked
                            ? [...current, item.id]
                            : current.filter((id) => id !== item.id),
                        )
                      }
                    />
                    <span className="truncate">{item.name}</span>
                  </label>
                </li>
              ))}
            </ul>
          </>
        )}
      </fieldset>
    </form>
  );
}

/** Global create/edit skill window. */
export function SkillEditor() {
  const { t } = useTranslation();
  const editor = useUi((state) => state.skillEditor);
  const close = useUi((state) => state.closeSkillEditor);
  const skills = useSkills();
  const skill = editor?.skillId ? skills.find((item) => item.id === editor.skillId) : undefined;

  return (
    <Dialog
      open={editor !== null}
      onOpenChange={(open) => !open && close()}
      title={t(skill ? 'skills.editTitle' : 'skills.new')}
      footer={
        <>
          <Button variant="ghost" onClick={close}>
            {t('common.cancel')}
          </Button>
          <Button variant="primary" type="submit" form="skill-form">
            {t(skill ? 'common.save' : 'skills.create')}
          </Button>
        </>
      }
    >
      {editor && <SkillForm key={editor.skillId ?? 'new'} skill={skill} onDone={close} />}
    </Dialog>
  );
}
