/**
 * Quest templates: a saved quest form to start new quests from. The number of places is
 * unlocked with skill points — a convenience, not progress.
 */
import {
  questInputSchema,
  questTemplateSchema,
  type QuestInput,
  type QuestTemplate,
  type Upgrade,
  type UpgradePurchase,
} from '../model';
import type { StorageAdapter } from '../ports';
import { getSettings } from '../settings';
import { newId } from '../time';
import { ownedUpgradeIds, upgradeCatalog } from '../upgrades/service';

export class TemplateLimitError extends Error {
  constructor(readonly slots: number) {
    super(`All ${slots} template places are taken`);
    this.name = 'TemplateLimitError';
  }
}

/** How many templates may be saved, given what has been unlocked. */
export function templateSlots(
  catalog: readonly Upgrade[],
  purchases: readonly UpgradePurchase[],
): number {
  const owned = ownedUpgradeIds(purchases);
  return catalog
    .filter((upgrade) => upgrade.kind === 'templates' && owned.has(upgrade.id))
    .reduce((sum, upgrade) => sum + (Number.parseInt(upgrade.value, 10) || 0), 0);
}

/** Saves a quest form as a template. Dates and one-off state are not carried over. */
export async function saveQuestTemplate(
  storage: StorageAdapter,
  name: string,
  quest: QuestInput,
  now: Date,
): Promise<QuestTemplate> {
  return storage.transaction(async (tx) => {
    const settings = await getSettings(tx);
    const slots = templateSlots(
      upgradeCatalog(await tx.getAll('upgrades'), settings.language),
      await tx.getAll('upgradePurchases'),
    );
    if ((await tx.getAll('questTemplates')).length >= slots) throw new TemplateLimitError(slots);
    const clean = questInputSchema.parse(quest);
    const template = questTemplateSchema.parse({
      id: newId(),
      name,
      quest: {
        ...clean,
        status: 'available',
        deadline: null,
        subtasks: clean.subtasks.map((subtask) => ({ ...subtask, done: false })),
      },
      createdAt: now.toISOString(),
    });
    await tx.put('questTemplates', template);
    return template;
  });
}

export async function deleteQuestTemplate(storage: StorageAdapter, id: string): Promise<void> {
  await storage.delete('questTemplates', id);
}
