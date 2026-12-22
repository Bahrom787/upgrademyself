import { describe, expect, it } from 'vitest';
import {
  addStarterSkills,
  buildSkillViews,
  catalogEntries,
  catalogSkillId,
  classTitleTiers,
  completeQuest,
  createQuest,
  createSkill,
  deleteSkill,
  deriveSkillXp,
  exportSkillTree,
  importSkillTree,
  MemoryStorage,
  moveSkills,
  PLAYER_ID,
  SKILL_CATEGORIES,
  SkillCycleError,
  skillHistory,
  skillProgress,
  undoCompletion,
  updateSkill,
  type SkillInput,
  type StorageAdapter,
} from '../src';
import { freshProfile, questInput, T0 } from './helpers';

const skillInput = (overrides: Partial<SkillInput> = {}): SkillInput => ({
  name: 'Python',
  description: '',
  category: 'programming',
  parentId: null,
  prerequisiteIds: [],
  classId: null,
  position: { x: 0, y: 0 },
  ...overrides,
});

async function views(storage: StorageAdapter) {
  return buildSkillViews(await storage.getAll('skills'), await storage.getAll('xpTransactions'));
}

describe('skill progression', () => {
  it('starts at level 0 and follows round(100 × (n + 1)^1.3)', () => {
    expect(skillProgress(0)).toMatchObject({ level: 0, xpForNextLevel: 100 });
    expect(skillProgress(99).level).toBe(0);
    expect(skillProgress(100)).toMatchObject({ level: 1, xpIntoLevel: 0, xpForNextLevel: 246 });
    expect(skillProgress(100 + 246).level).toBe(2);
    expect(skillProgress(-5).level).toBe(0);
  });

  it('gives a linked skill the quest XP and reports the level-up', async () => {
    const storage = await freshProfile();
    const python = await createSkill(storage, skillInput(), T0);
    const quest = await createQuest(
      storage,
      questInput({ xpReward: 120, skillIds: [python.id] }),
      T0,
    );
    const result = await completeQuest(storage, quest.id, T0);

    expect(result.skills).toEqual([
      { skillId: python.id, name: 'Python', xpGained: 120, levelBefore: 0, levelAfter: 1 },
    ]);
    const [view] = await views(storage);
    expect(view).toMatchObject({ state: 'active', progress: { level: 1, xpIntoLevel: 20 } });
    // Character XP is unaffected by how many skills a quest has.
    expect((await storage.get('characters', PLAYER_ID))?.totalXp).toBe(120);
  });

  it('shares XP equally between several skills', async () => {
    const storage = await freshProfile();
    const a = await createSkill(storage, skillInput({ name: 'A' }), T0);
    const b = await createSkill(storage, skillInput({ name: 'B' }), T0);
    const quest = await createQuest(
      storage,
      questInput({ xpReward: 150, skillIds: [a.id, b.id] }),
      T0,
    );
    await completeQuest(storage, quest.id, T0);
    expect(deriveSkillXp(await storage.getAll('xpTransactions'))).toEqual({
      [a.id]: 75,
      [b.id]: 75,
    });
  });

  it('takes skill XP back when the completion is undone', async () => {
    const storage = await freshProfile();
    const python = await createSkill(storage, skillInput(), T0);
    const quest = await createQuest(
      storage,
      questInput({ xpReward: 300, skillIds: [python.id] }),
      T0,
    );
    const done = await completeQuest(storage, quest.id, T0);
    await undoCompletion(storage, done.completion.id, T0);

    const [view] = await views(storage);
    expect(view).toMatchObject({ state: 'available', progress: { level: 0, totalXp: 0 } });
    expect(skillHistory(python.id, await storage.getAll('xpTransactions'))).toHaveLength(2);
  });

  it('ignores links to skills that no longer exist', async () => {
    const storage = await freshProfile();
    const quest = await createQuest(storage, questInput({ skillIds: ['ghost'] }), T0);
    const result = await completeQuest(storage, quest.id, T0);
    expect(result.skills).toEqual([]);
    expect((await storage.getAll('xpTransactions'))[0]?.skillIds).toEqual([]);
  });
});

describe('prerequisites', () => {
  it('locks a skill until its prerequisites reach level 1', async () => {
    const storage = await freshProfile();
    const python = await createSkill(storage, skillInput(), T0);
    const ml = await createSkill(
      storage,
      skillInput({ name: 'Machine Learning', prerequisiteIds: [python.id] }),
      T0,
    );
    const stateOf = async (id: string) => (await views(storage)).find((v) => v.skill.id === id);

    expect(await stateOf(ml.id)).toMatchObject({ state: 'locked' });
    expect((await stateOf(ml.id))?.unmetPrerequisites.map((s) => s.name)).toEqual(['Python']);

    const quest = await createQuest(
      storage,
      questInput({ xpReward: 100, skillIds: [python.id] }),
      T0,
    );
    await completeQuest(storage, quest.id, T0);
    expect(await stateOf(ml.id)).toMatchObject({ state: 'available', unmetPrerequisites: [] });
  });

  it('never blocks real work: a locked skill that earns XP becomes active', async () => {
    const storage = await freshProfile();
    const python = await createSkill(storage, skillInput(), T0);
    const ml = await createSkill(
      storage,
      skillInput({ name: 'Machine Learning', prerequisiteIds: [python.id] }),
      T0,
    );
    const quest = await createQuest(storage, questInput({ xpReward: 50, skillIds: [ml.id] }), T0);
    await completeQuest(storage, quest.id, T0);
    const view = (await views(storage)).find((v) => v.skill.id === ml.id);
    expect(view?.state).toBe('active');
    expect(view?.progress.totalXp).toBe(50);
  });

  it('rejects prerequisite and parent loops, and drops unknown or self links', async () => {
    const storage = await freshProfile();
    const a = await createSkill(storage, skillInput({ name: 'A' }), T0);
    const b = await createSkill(storage, skillInput({ name: 'B', prerequisiteIds: [a.id] }), T0);
    const c = await createSkill(storage, skillInput({ name: 'C', prerequisiteIds: [b.id] }), T0);

    await expect(
      updateSkill(storage, a.id, { prerequisiteIds: [c.id] }, T0),
    ).rejects.toBeInstanceOf(SkillCycleError);
    await updateSkill(storage, b.id, { parentId: a.id }, T0);
    await expect(updateSkill(storage, a.id, { parentId: b.id }, T0)).rejects.toBeInstanceOf(
      SkillCycleError,
    );

    const cleaned = await updateSkill(
      storage,
      c.id,
      { prerequisiteIds: [c.id, 'ghost', b.id, b.id], parentId: 'ghost' },
      T0,
    );
    expect(cleaned).toMatchObject({ prerequisiteIds: [b.id], parentId: null });
    expect((await storage.get('skills', a.id))?.prerequisiteIds).toEqual([]);
  });
});

describe('editing skills', () => {
  it('validates input', async () => {
    const storage = await freshProfile();
    await expect(createSkill(storage, skillInput({ name: '  ' }), T0)).rejects.toThrow();
    await expect(createSkill(storage, skillInput({ category: '' }), T0)).rejects.toThrow();
    expect(await storage.getAll('skills')).toHaveLength(0);
  });

  it('saves map positions in bulk', async () => {
    const storage = await freshProfile();
    const a = await createSkill(storage, skillInput(), T0);
    await moveSkills(storage, { [a.id]: { x: 320, y: -40 }, ghost: { x: 1, y: 1 } }, T0);
    expect((await storage.get('skills', a.id))?.position).toEqual({ x: 320, y: -40 });
  });

  it('deleting a skill detaches it everywhere but keeps earned XP', async () => {
    const storage = await freshProfile();
    const a = await createSkill(storage, skillInput({ name: 'A' }), T0);
    const b = await createSkill(
      storage,
      skillInput({ name: 'B', prerequisiteIds: [a.id], parentId: a.id }),
      T0,
    );
    const quest = await createQuest(
      storage,
      questInput({ xpReward: 80, skillIds: [a.id, b.id] }),
      T0,
    );
    await completeQuest(storage, quest.id, T0);
    await deleteSkill(storage, a.id, T0);

    expect(await storage.get('skills', a.id)).toBeUndefined();
    expect(await storage.get('skills', b.id)).toMatchObject({
      prerequisiteIds: [],
      parentId: null,
    });
    expect((await storage.get('quests', quest.id))?.skillIds).toEqual([b.id]);
    expect((await storage.get('characters', PLAYER_ID))?.totalXp).toBe(80);
    expect((await views(storage))[0]?.progress.totalXp).toBe(40);
  });
});

describe('starter catalogue', () => {
  it('contains the 50 skills of the specification, wired without loops', () => {
    const entries = catalogEntries(SKILL_CATEGORIES, 'ru');
    expect(entries).toHaveLength(50);
    expect(new Set(entries.map((entry) => entry.id)).size).toBe(50);
    const ids = new Set(entries.map((entry) => entry.id));
    for (const entry of entries) {
      for (const id of entry.prerequisiteIds) expect(ids.has(id), `${entry.id} → ${id}`).toBe(true);
    }
    // Prerequisites always sit in an earlier column.
    const byId = new Map(entries.map((entry) => [entry.id, entry]));
    for (const entry of entries) {
      for (const id of entry.prerequisiteIds) {
        const required = byId.get(id)!;
        if (required.category === entry.category) {
          expect(required.position.x).toBeLessThan(entry.position.x);
        }
      }
    }
    // No two skills share a spot.
    expect(new Set(entries.map((e) => `${e.position.x}:${e.position.y}`)).size).toBe(50);
  });

  it('localizes names', () => {
    const name = (language: 'ru' | 'en' | 'uz') =>
      catalogEntries(['education'], language).find(
        (entry) => entry.id === catalogSkillId('mathematics'),
      )?.name;
    expect([name('ru'), name('en'), name('uz')]).toEqual([
      'Математика',
      'Mathematics',
      'Matematika',
    ]);
  });

  it('is added on request, never twice, and never overwrites edits', async () => {
    const storage = await freshProfile();
    expect(await addStarterSkills(storage, ['karate'], 'ru', T0)).toBe(7);
    await updateSkill(storage, catalogSkillId('kata'), { name: 'Моя ката' }, T0);

    expect(await addStarterSkills(storage, ['karate', 'personal'], 'ru', T0)).toBe(9);
    expect(await addStarterSkills(storage, SKILL_CATEGORIES, 'ru', T0)).toBe(34);
    expect(await storage.getAll('skills')).toHaveLength(50);
    expect((await storage.get('skills', catalogSkillId('kata')))?.name).toBe('Моя ката');

    const all = await views(storage);
    expect(all.find((v) => v.skill.id === catalogSkillId('html'))?.state).toBe('available');
    expect(all.find((v) => v.skill.id === catalogSkillId('css'))?.state).toBe('locked');
  });
});

describe('sharing a skill tree', () => {
  it('round-trips through export and import, skipping skills that already exist', async () => {
    const source = await freshProfile();
    await addStarterSkills(source, ['education'], 'en', T0);
    const file = JSON.parse(JSON.stringify(await exportSkillTree(source)));

    const target = new MemoryStorage();
    expect(await importSkillTree(target, file, T0)).toEqual({ added: 12, skipped: 0 });
    expect(await importSkillTree(target, file, T0)).toEqual({ added: 0, skipped: 12 });
    expect((await target.get('skills', catalogSkillId('sat-math')))?.prerequisiteIds).toHaveLength(
      2,
    );
  });

  it('rejects foreign files and neutralizes hostile links', async () => {
    const storage = new MemoryStorage();
    expect(await importSkillTree(storage, { format: 'nope' }, T0)).toBeNull();
    expect(await importSkillTree(storage, 'text', T0)).toBeNull();

    const iso = T0.toISOString();
    const loop = (id: string, requires: string) => ({
      ...skillInput({ name: id, prerequisiteIds: [requires], classId: 'some-class' }),
      id,
      createdAt: iso,
      updatedAt: iso,
    });
    const result = await importSkillTree(
      storage,
      { format: 'system-skill-tree', version: 1, skills: [loop('x', 'y'), loop('y', 'x')] },
      T0,
    );
    expect(result).toEqual({ added: 2, skipped: 0 });
    const skills = await storage.getAll('skills');
    expect(skills.every((skill) => skill.classId === null)).toBe(true);
    // The loop is broken: at most one direction survives.
    expect(skills.filter((skill) => skill.prerequisiteIds.length > 0).length).toBeLessThan(2);
  });
});

describe('class titles', () => {
  it('unlocks tiers by class level', () => {
    expect(classTitleTiers(0)).toMatchObject({ unlocked: [], next: { id: 'novice', level: 2 } });
    expect(classTitleTiers(500).unlocked.map((tier) => tier.id)).toEqual(['novice']);
    expect(classTitleTiers(10_000_000)).toMatchObject({ next: null });
  });
});
