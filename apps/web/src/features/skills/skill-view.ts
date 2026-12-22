import { SKILL_CATEGORIES, type SkillState, type SkillView } from '@system/core';
import type { TFunction } from 'i18next';

/** Built-in categories are translated; custom ones are shown as the user typed them. */
export function categoryLabel(category: string, t: TFunction): string {
  return (SKILL_CATEGORIES as readonly string[]).includes(category)
    ? t(`skills.category.${category}`)
    : category;
}

/** Maps what the user typed back to a built-in category id when it matches a label. */
export function categoryFromLabel(label: string, t: TFunction): string {
  const clean = label.trim();
  const match = SKILL_CATEGORIES.find(
    (id) => t(`skills.category.${id}`).toLowerCase() === clean.toLowerCase(),
  );
  return match ?? clean;
}

export const STATE_TONES: Record<SkillState, 'neutral' | 'primary' | 'success'> = {
  locked: 'neutral',
  available: 'primary',
  active: 'success',
};

export function groupByCategory(views: readonly SkillView[]): [string, SkillView[]][] {
  const groups = new Map<string, SkillView[]>();
  for (const view of views) {
    const list = groups.get(view.skill.category) ?? [];
    list.push(view);
    groups.set(view.skill.category, list);
  }
  const order = (category: string): number => {
    const index = (SKILL_CATEGORIES as readonly string[]).indexOf(category);
    return index === -1 ? SKILL_CATEGORIES.length : index;
  };
  return [...groups.entries()]
    .sort(([a], [b]) => order(a) - order(b) || a.localeCompare(b))
    .map(([category, list]) => [
      category,
      list.sort((a, b) => a.skill.name.localeCompare(b.skill.name)),
    ]);
}
