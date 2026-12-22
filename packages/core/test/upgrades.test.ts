import { describe, expect, it } from 'vitest';
import {
  builtInUpgradeId,
  builtInUpgrades,
  completeQuest,
  createQuest,
  createSkill,
  deleteQuestTemplate,
  deleteUpgrade,
  deriveSkillXp,
  equipUpgrade,
  formulaFromSettings,
  getSettings,
  InsufficientPointsError,
  ownedUpgradeIds,
  PLAYER_ID,
  playerSnapshot,
  purchaseUpgrade,
  refundUpgrade,
  resetUpgrades,
  saveQuestTemplate,
  saveUpgrade,
  skillPointHistory,
  TemplateLimitError,
  templateSlots,
  undoCompletion,
  UniqueConstraintError,
  UPGRADE_KINDS,
  upgradeCatalog,
  UpgradeNotOwnedError,
  type StorageAdapter,
} from '../src';
import { freshProfile, ledgerSum, questInput, T0 } from './helpers';

const id = builtInUpgradeId;

/** Completes `count` quests of 5 000 XP: 1 → level 3 (2 points), 2 → level 4 (3 points). */
async function earn(storage: StorageAdapter, count: number): Promise<string[]> {
  const completions: string[] = [];
  for (let index = 0; index < count; index += 1) {
    const quest = await createQuest(
      storage,
      questInput({ title: `Big quest ${index}`, xpReward: 5000 }),
      T0,
    );
    const done = await completeQuest(storage, quest.id, new Date(T0.getTime() + index * 1000));
    completions.push(done.completion!.id);
  }
  return completions;
}

async function points(storage: StorageAdapter) {
  return playerSnapshot((await storage.get('characters', PLAYER_ID))!, await getSettings(storage))
    .skillPoints;
}

describe('upgrade catalogue', () => {
  it('has every kind, unique ids and sane costs in all three languages', () => {
    for (const language of ['ru', 'en', 'uz'] as const) {
      const catalog = builtInUpgrades(language);
      expect(new Set(catalog.map((upgrade) => upgrade.id)).size).toBe(catalog.length);
      expect(new Set(catalog.map((upgrade) => upgrade.kind))).toEqual(new Set(UPGRADE_KINDS));
      expect(catalog.every((upgrade) => upgrade.cost >= 1 && upgrade.name.length > 0)).toBe(true);
    }
  });
});

describe('skill points', () => {
  it('are spent on upgrades, cannot go below zero and never buy twice', async () => {
    const storage = await freshProfile();
    await expect(purchaseUpgrade(storage, id('title-first-step'), T0)).rejects.toThrow(
      InsufficientPointsError,
    );
    await earn(storage, 1);
    expect(await points(storage)).toEqual({ earned: 2, spent: 0, available: 2 });

    const first = await purchaseUpgrade(storage, id('title-first-step'), T0);
    expect(first.outcome).toBe('purchased');
    const again = await purchaseUpgrade(storage, id('title-first-step'), T0);
    expect(again.outcome).toBe('already-owned');
    expect(await points(storage)).toEqual({ earned: 2, spent: 1, available: 1 });

    // One point left: a 2-point frame is out of reach, a 1-point emblem is not.
    await expect(purchaseUpgrade(storage, id('frame-hex'), T0)).rejects.toThrow(
      InsufficientPointsError,
    );
    await purchaseUpgrade(storage, id('emblem-comet'), T0);
    expect(await points(storage)).toEqual({ earned: 2, spent: 2, available: 0 });
    await expect(purchaseUpgrade(storage, 'no-such-upgrade', T0)).rejects.toThrow();
  });

  it('are protected against a double purchase even when two requests race', async () => {
    const storage = await freshProfile();
    await earn(storage, 2);
    const results = await Promise.allSettled(
      Array.from({ length: 5 }, () => purchaseUpgrade(storage, id('emblem-lotus'), T0)),
    );
    expect(results.every((result) => result.status === 'fulfilled')).toBe(true);
    expect(
      (await storage.getAll('upgradePurchases')).filter((item) => !item.refundedAt),
    ).toHaveLength(1);
    expect((await points(storage)).spent).toBe(1);
    // The unique index is the last line of defence.
    const [owned] = await storage.getAll('upgradePurchases');
    await expect(storage.put('upgradePurchases', { ...owned!, id: 'forged' })).rejects.toThrow(
      UniqueConstraintError,
    );
  });

  it('never touch XP, levels or skill progress', async () => {
    const storage = await freshProfile();
    const skill = await createSkill(
      storage,
      {
        name: 'Rust',
        description: '',
        category: 'programming',
        parentId: null,
        prerequisiteIds: [],
        classId: null,
        position: { x: 0, y: 0 },
      },
      T0,
    );
    await earn(storage, 2);
    const before = {
      xp: (await ledgerSum(storage)).xp,
      total: (await storage.get('characters', PLAYER_ID))!.totalXp,
      skill: deriveSkillXp(await storage.getAll('xpTransactions'))[skill.id] ?? 0,
      entries: (await storage.getAll('xpTransactions')).length,
    };
    for (const upgrade of ['title-pathfinder', 'emblem-flame']) {
      await purchaseUpgrade(storage, id(upgrade), T0);
    }
    await resetUpgrades(storage, T0);
    expect({
      xp: (await ledgerSum(storage)).xp,
      total: (await storage.get('characters', PLAYER_ID))!.totalXp,
      skill: deriveSkillXp(await storage.getAll('xpTransactions'))[skill.id] ?? 0,
      entries: (await storage.getAll('xpTransactions')).length,
    }).toEqual(before);
    // No upgrade kind is about XP or levels at all.
    expect(
      builtInUpgrades('en').some((upgrade) => /\bxp\b.*\+|\blevel up\b/i.test(upgrade.description)),
    ).toBe(false);
  });

  it('can be refunded one by one or all at once, and bought again', async () => {
    const storage = await freshProfile();
    await earn(storage, 2);
    await purchaseUpgrade(storage, id('title-first-step'), T0);
    await purchaseUpgrade(storage, id('frame-hex'), T0);
    await equipUpgrade(storage, 'frameId', id('frame-hex'), T0);
    expect(await points(storage)).toMatchObject({ spent: 3, available: 0 });

    expect(await refundUpgrade(storage, id('frame-hex'), T0)).toBe(true);
    expect(await refundUpgrade(storage, id('frame-hex'), T0)).toBe(false);
    expect((await storage.get('characters', PLAYER_ID))?.cosmetics.frameId).toBeNull();
    expect(await points(storage)).toMatchObject({ spent: 1, available: 2 });

    await purchaseUpgrade(storage, id('frame-hex'), T0);
    expect(await resetUpgrades(storage, T0)).toBe(2);
    expect(await points(storage)).toMatchObject({ spent: 0, available: 3 });
    expect(ownedUpgradeIds(await storage.getAll('upgradePurchases')).size).toBe(0);
    // The history keeps every purchase, including the refunded ones.
    expect(await storage.getAll('upgradePurchases')).toHaveLength(3);
  });

  it('equips only what is unlocked and only in the matching slot', async () => {
    const storage = await freshProfile();
    await earn(storage, 2);
    await expect(equipUpgrade(storage, 'titleId', id('title-first-step'), T0)).rejects.toThrow(
      UpgradeNotOwnedError,
    );
    await purchaseUpgrade(storage, id('title-first-step'), T0);
    await expect(equipUpgrade(storage, 'frameId', id('title-first-step'), T0)).rejects.toThrow();
    const worn = await equipUpgrade(storage, 'titleId', id('title-first-step'), T0);
    expect(worn.cosmetics.titleId).toBe(id('title-first-step'));
    expect((await equipUpgrade(storage, 'titleId', null, T0)).cosmetics.titleId).toBeNull();
  });

  it('stay spent when a level is lost — nothing is taken away — but buying waits', async () => {
    const storage = await freshProfile();
    const [, second] = await earn(storage, 2);
    await purchaseUpgrade(storage, id('title-architect'), T0); // 3 points
    await undoCompletion(storage, second!, T0);
    expect(await points(storage)).toEqual({ earned: 2, spent: 3, available: 0 });
    expect(
      ownedUpgradeIds(await storage.getAll('upgradePurchases')).has(id('title-architect')),
    ).toBe(true);
    await expect(purchaseUpgrade(storage, id('emblem-gate'), T0)).rejects.toThrow(
      InsufficientPointsError,
    );
  });

  it('lists what was earned and spent, without paying a regained level twice', async () => {
    const storage = await freshProfile();
    const [first] = await earn(storage, 1);
    await purchaseUpgrade(storage, id('emblem-crane'), new Date(T0.getTime() + 5000));
    await refundUpgrade(storage, id('emblem-crane'), new Date(T0.getTime() + 6000));
    await undoCompletion(storage, first!, new Date(T0.getTime() + 7000));
    const again = await createQuest(storage, questInput({ title: 'Again', xpReward: 5000 }), T0);
    await completeQuest(storage, again.id, new Date(T0.getTime() + 8000));

    const settings = await getSettings(storage);
    const history = skillPointHistory(
      await storage.getAll('xpTransactions'),
      await storage.getAll('upgradePurchases'),
      formulaFromSettings(settings),
      settings.progression.skillPointsPerLevel,
    );
    expect(
      history
        .filter((event) => event.kind === 'earned')
        .map((event) => event.level)
        .sort(),
    ).toEqual([2, 3]);
    expect(history.filter((event) => event.kind === 'spent')).toMatchObject([{ amount: -1 }]);
    expect(history.filter((event) => event.kind === 'refunded')).toMatchObject([{ amount: 1 }]);
    expect(history.reduce((sum, event) => sum + event.amount, 0)).toBe(2);
  });
});

describe('upgrade editor', () => {
  it('adds custom titles, specializations and collectibles, and nothing else', async () => {
    const storage = await freshProfile();
    const custom = await saveUpgrade(
      storage,
      {
        id: null,
        kind: 'title',
        name: 'Tsinghua Dreamer',
        description: '',
        cost: 4,
        value: 'ignored',
      },
      T0,
    );
    expect(custom).toMatchObject({ builtIn: false, value: '', cost: 4 });
    await saveUpgrade(
      storage,
      {
        id: null,
        kind: 'specialization',
        name: 'Debugger',
        description: '',
        cost: 2,
        value: 'logic',
      },
      T0,
    );
    await expect(
      saveUpgrade(
        storage,
        {
          id: null,
          kind: 'specialization',
          name: 'X',
          description: '',
          cost: 2,
          value: 'strength',
        },
        T0,
      ),
    ).rejects.toThrow(RangeError);
    await expect(
      saveUpgrade(
        storage,
        { id: null, kind: 'collectible', name: 'X', description: '', cost: 1, value: 'skull' },
        T0,
      ),
    ).rejects.toThrow(RangeError);
    // A custom entry cannot pose as something the app has to implement.
    for (const kind of ['frame', 'accent', 'visual', 'templates'] as const) {
      await expect(
        saveUpgrade(
          storage,
          { id: null, kind, name: 'X', description: '', cost: 1, value: '999' },
          T0,
        ),
      ).rejects.toThrow(RangeError);
    }
    await expect(
      saveUpgrade(
        storage,
        { id: null, kind: 'title', name: 'Free', description: '', cost: 0, value: '' },
        T0,
      ),
    ).rejects.toThrow();

    const catalog = upgradeCatalog(await storage.getAll('upgrades'), 'ru');
    expect(catalog.filter((upgrade) => !upgrade.builtIn).map((upgrade) => upgrade.name)).toEqual([
      'Tsinghua Dreamer',
      'Debugger',
    ]);
  });

  it('edits the cost and name of a built-in but not what it does; deleting restores it', async () => {
    const storage = await freshProfile();
    const edited = await saveUpgrade(
      storage,
      {
        id: id('templates-3'),
        kind: 'title',
        name: 'Мои шаблоны',
        description: '',
        cost: 1,
        value: '9999',
      },
      T0,
    );
    expect(edited).toMatchObject({
      kind: 'templates',
      value: '3',
      cost: 1,
      name: 'Мои шаблоны',
      builtIn: true,
    });
    await deleteUpgrade(storage, id('templates-3'), T0);
    const restored = upgradeCatalog(await storage.getAll('upgrades'), 'ru').find(
      (upgrade) => upgrade.id === id('templates-3'),
    );
    expect(restored).toMatchObject({ cost: 2, name: 'Шаблоны квестов ×3' });
  });

  it('refunds a custom upgrade when it is deleted', async () => {
    const storage = await freshProfile();
    await earn(storage, 1);
    const custom = await saveUpgrade(
      storage,
      { id: null, kind: 'title', name: 'Night Owl', description: '', cost: 2, value: '' },
      T0,
    );
    await purchaseUpgrade(storage, custom.id, T0);
    await equipUpgrade(storage, 'titleId', custom.id, T0);
    await deleteUpgrade(storage, custom.id, T0);
    expect(await points(storage)).toMatchObject({ spent: 0, available: 2 });
    expect((await storage.get('characters', PLAYER_ID))?.cosmetics.titleId).toBeNull();
  });
});

describe('quest templates', () => {
  it('need unlocked places and keep the form without dates or ticks', async () => {
    const storage = await freshProfile();
    const form = questInput({
      title: 'SAT practice set',
      deadline: T0.toISOString(),
      subtasks: [{ id: 's1', title: 'Check answers', done: true }],
    });
    await expect(saveQuestTemplate(storage, 'SAT', form, T0)).rejects.toThrow(TemplateLimitError);

    await earn(storage, 1);
    await purchaseUpgrade(storage, id('templates-3'), T0);
    const catalog = upgradeCatalog(await storage.getAll('upgrades'), 'ru');
    expect(templateSlots(catalog, await storage.getAll('upgradePurchases'))).toBe(3);

    const template = await saveQuestTemplate(storage, 'SAT', form, T0);
    expect(template.quest).toMatchObject({
      title: 'SAT practice set',
      deadline: null,
      status: 'available',
    });
    expect(template.quest.subtasks[0]?.done).toBe(false);
    await saveQuestTemplate(storage, 'Two', form, T0);
    await saveQuestTemplate(storage, 'Three', form, T0);
    await expect(saveQuestTemplate(storage, 'Four', form, T0)).rejects.toThrow(TemplateLimitError);

    // Giving the points back keeps existing templates but frees no new places.
    await refundUpgrade(storage, id('templates-3'), T0);
    expect(await storage.getAll('questTemplates')).toHaveLength(3);
    await deleteQuestTemplate(storage, template.id);
    await expect(saveQuestTemplate(storage, 'Again', form, T0)).rejects.toThrow(TemplateLimitError);
  });
});
