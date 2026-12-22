/**
 * Backward compatibility: data written by released versions must keep working.
 * `fixtures/backup-v1.json` was produced by the 0.1.0 code (schema version 1).
 */
import { describe, expect, it } from 'vitest';
import {
  buildSkillViews,
  builtInUpgradeId,
  campaignProgress,
  completeQuest,
  createSkill,
  evaluateAchievements,
  exportSnapshot,
  getSettings,
  goalProgress,
  importSnapshot,
  MemoryStorage,
  parseSnapshot,
  PLAYER_ID,
  purchaseUpgrade,
  readJournalEntry,
  SCHEMA_VERSION,
  unlockJournal,
  updateQuest,
} from '../src';
import v1 from './fixtures/backup-v1.json';
import v2 from './fixtures/backup-v2.json';
import v3 from './fixtures/backup-v3.json';
import v4 from './fixtures/backup-v4.json';
import v5 from './fixtures/backup-v5.json';
import v6 from './fixtures/backup-v6.json';
import v7 from './fixtures/backup-v7.json';
import v8 from './fixtures/backup-v8.json';
import v9 from './fixtures/backup-v9.json';
import { T0 } from './helpers';

describe('schema v1 backups', () => {
  it('are accepted, verified against their own checksum and upgraded', async () => {
    const parsed = await parseSnapshot(JSON.parse(JSON.stringify(v1)));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    expect(v1.schemaVersion).toBe(1);
    expect(parsed.snapshot.schemaVersion).toBe(SCHEMA_VERSION);
    expect(parsed.summary).toMatchObject({
      quests: 4,
      xpTransactions: 4,
      skills: 0,
      goals: 0,
      campaigns: 0,
      classes: 14,
    });
    expect(parsed.snapshot.tables.quests.every((quest) => Array.isArray(quest.skillIds))).toBe(
      true,
    );
    expect(parsed.snapshot.tables.xpTransactions.every((tx) => Array.isArray(tx.skillIds))).toBe(
      true,
    );
  });

  it('still detect tampering', async () => {
    const tampered = JSON.parse(JSON.stringify(v1));
    tampered.tables.characters[0].totalXp = 999_999;
    expect(await parseSnapshot(tampered)).toMatchObject({ ok: false, error: 'checksum-mismatch' });
  });

  it('restore every value and keep working with the new engines', async () => {
    const parsed = await parseSnapshot(JSON.parse(JSON.stringify(v1)));
    if (!parsed.ok) throw new Error('fixture must parse');
    const storage = new MemoryStorage();
    await importSnapshot(storage, parsed.snapshot);

    expect(await storage.get('characters', PLAYER_ID)).toMatchObject({
      name: 'Bahrom',
      title: 'Future ML Engineer',
      totalXp: 180,
      credits: 36,
    });
    expect((await storage.getAll('settings'))[0]).toMatchObject({ themeId: 'shadow-purple' });

    // An old quest can be linked to a new skill and completed.
    const open = (await storage.getAll('quests')).find((quest) => quest.title === 'Открытый квест');
    const skill = await createSkill(
      storage,
      {
        name: 'SAT Math',
        description: '',
        category: 'education',
        parentId: null,
        prerequisiteIds: [],
        classId: null,
        position: { x: 0, y: 0 },
      },
      T0,
    );
    await updateQuest(
      storage,
      open!.id,
      { ...open!, status: 'in_progress', skillIds: [skill.id] },
      T0,
    );
    const result = await completeQuest(storage, open!.id, T0);
    expect(result.skills[0]).toMatchObject({ name: 'SAT Math', xpGained: 80 });
    expect((await storage.get('characters', PLAYER_ID))?.totalXp).toBe(260);

    const [view] = buildSkillViews(
      await storage.getAll('skills'),
      await storage.getAll('xpTransactions'),
    );
    expect(view?.progress.totalXp).toBe(80);

    // And the result exports as a current-version backup that parses again.
    const again = await parseSnapshot(
      JSON.parse(JSON.stringify(await exportSnapshot(storage, T0))),
    );
    expect(again.ok).toBe(true);
  });
});

describe('schema v2 backups', () => {
  it('are accepted, upgraded and keep skill progress', async () => {
    const parsed = await parseSnapshot(JSON.parse(JSON.stringify(v2)));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(v2.schemaVersion).toBe(2);
    expect(parsed.summary).toMatchObject({ quests: 3, skills: 13, goals: 0, campaigns: 0 });
    expect(
      parsed.snapshot.tables.quests.every(
        (quest) => quest.goalId === null && quest.campaignId === null && quest.stageId === null,
      ),
    ).toBe(true);

    const storage = new MemoryStorage();
    await importSnapshot(storage, parsed.snapshot);
    expect(await storage.get('characters', PLAYER_ID)).toMatchObject({
      name: 'Bahrom',
      totalXp: 150,
    });
    const views = buildSkillViews(
      await storage.getAll('skills'),
      await storage.getAll('xpTransactions'),
    );
    expect(views.find((view) => view.skill.name === 'SAT Math')?.progress.totalXp).toBe(75);
    expect(views.find((view) => view.skill.name === 'Tauri')?.progress.totalXp).toBe(0);
  });

  it('still detect tampering', async () => {
    const tampered = JSON.parse(JSON.stringify(v2));
    tampered.tables.skills[0].name = 'Hacked';
    expect(await parseSnapshot(tampered)).toMatchObject({ ok: false, error: 'checksum-mismatch' });
  });
});

describe('schema v3 backups', () => {
  it('are accepted, upgraded and keep goals, campaigns and their progress', async () => {
    const parsed = await parseSnapshot(JSON.parse(JSON.stringify(v3)));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(v3.schemaVersion).toBe(3);
    expect(parsed.summary).toMatchObject({ goals: 2, campaigns: 1, habits: 0, focusSessions: 0 });

    const storage = new MemoryStorage();
    await importSnapshot(storage, parsed.snapshot);
    expect(await storage.get('characters', PLAYER_ID)).toMatchObject({
      name: 'Bahrom',
      totalXp: 400,
    });
    // Settings written before recovery mode existed get its default.
    expect((await getSettings(storage)).recovery).toEqual({
      active: false,
      startedAt: null,
      until: null,
      note: '',
    });

    const quests = await storage.getAll('quests');
    const goals = await storage.getAll('goals');
    const [campaign] = await storage.getAll('campaigns');
    expect(campaignProgress(campaign!, quests)).toMatchObject({ done: 2, total: 12 });
    const main = goals.find((goal) => goal.parentId === null)!;
    expect(goalProgress(main, quests, goals)).toMatchObject({ done: 3, total: 4 });
  });
});

describe('schema v4 backups', () => {
  it('are accepted, upgraded and keep habits, focus sessions and recovery mode', async () => {
    const parsed = await parseSnapshot(JSON.parse(JSON.stringify(v4)));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(v4.schemaVersion).toBe(4);
    expect(parsed.summary).toMatchObject({
      habits: 2,
      focusSessions: 1,
      calendarEvents: 0,
      projects: 0,
      projectItems: 0,
    });
    expect(parsed.snapshot.tables.quests.every((quest) => quest.projectId === null)).toBe(true);

    const storage = new MemoryStorage();
    await importSnapshot(storage, parsed.snapshot);
    expect(await storage.get('characters', PLAYER_ID)).toMatchObject({
      name: 'Bahrom',
      totalXp: 130,
    });
    expect((await getSettings(storage)).recovery).toMatchObject({ active: true, note: 'Cold' });
    expect(await storage.getAll('habitCompletions')).toHaveLength(2);
  });

  it('still detect tampering', async () => {
    const tampered = JSON.parse(JSON.stringify(v4));
    tampered.tables.habits[0].xpReward = 200;
    expect(await parseSnapshot(tampered)).toMatchObject({ ok: false, error: 'checksum-mismatch' });
  });
});

describe('schema v5 backups', () => {
  it('are accepted, upgraded and keep the calendar and projects', async () => {
    const parsed = await parseSnapshot(JSON.parse(JSON.stringify(v5)));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(v5.schemaVersion).toBe(5);
    expect(parsed.summary).toMatchObject({
      calendarEvents: 6,
      projects: 1,
      projectItems: 1,
      books: 0,
      notes: 0,
      journalEntries: 0,
    });

    const storage = new MemoryStorage();
    await importSnapshot(storage, parsed.snapshot);
    expect(await storage.get('characters', PLAYER_ID)).toMatchObject({
      name: 'Bahrom',
      totalXp: 125,
    });
    // Settings written before the journal existed get it unlocked.
    expect((await getSettings(storage)).journal).toEqual({ lock: null });
    expect((await storage.get('calendarEvents', 'schedule-karate'))?.skipDates).toEqual([
      '2026-03-11',
    ]);
    const [project] = await storage.getAll('projects');
    expect(project?.releases).toHaveLength(1);
  });

  it('still detect tampering', async () => {
    const tampered = JSON.parse(JSON.stringify(v5));
    tampered.tables.projects[0].name = 'Hacked';
    expect(await parseSnapshot(tampered)).toMatchObject({ ok: false, error: 'checksum-mismatch' });
  });
});

describe('schema v6 backups', () => {
  it('are accepted, upgraded and keep the library, notes and the locked journal', async () => {
    const parsed = await parseSnapshot(JSON.parse(JSON.stringify(v6)));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(v6.schemaVersion).toBe(6);
    expect(parsed.summary).toMatchObject({
      books: 1,
      readingSessions: 1,
      notes: 2,
      journalEntries: 1,
      upgrades: 0,
      upgradePurchases: 0,
      questTemplates: 0,
    });

    const storage = new MemoryStorage();
    await importSnapshot(storage, parsed.snapshot);
    const character = await storage.get('characters', PLAYER_ID);
    expect(character).toMatchObject({ name: 'Bahrom', totalXp: 6310, skillPointsSpent: 0 });
    // A character saved before cosmetics existed wears nothing.
    expect(character?.cosmetics).toEqual({
      titleId: null,
      frameId: null,
      accentId: null,
      specializationId: null,
    });
    // The journal is still locked and still opens with its passphrase.
    const [entry] = await storage.getAll('journalEntries');
    expect(entry?.encrypted).toBe(true);
    const key = await unlockJournal(storage, 'fixture passphrase');
    expect(await readJournalEntry(entry!, key)).toMatchObject({ title: 'Mock test' });
    // Points earned before the upgrade can be spent now.
    const bought = await purchaseUpgrade(storage, builtInUpgradeId('title-first-step'), T0);
    expect(bought.outcome).toBe('purchased');
  });
});

describe('schema v7 backups', () => {
  it('are accepted, upgraded and keep upgrades, cosmetics and templates', async () => {
    const parsed = await parseSnapshot(JSON.parse(JSON.stringify(v7)));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(v7.schemaVersion).toBe(7);
    expect(parsed.summary).toMatchObject({
      upgrades: 1,
      upgradePurchases: 3,
      questTemplates: 1,
      aiProviders: 0,
      aiConversations: 0,
      aiMessages: 0,
      aiMemories: 0,
    });

    const storage = new MemoryStorage();
    await importSnapshot(storage, parsed.snapshot);
    expect(await storage.get('characters', PLAYER_ID)).toMatchObject({
      totalXp: 15000,
      skillPointsSpent: 3,
      cosmetics: { titleId: builtInUpgradeId('title-first-step') },
    });
    // Settings saved before SYSTEM AI existed: no provider, nothing agreed to.
    expect((await getSettings(storage)).ai).toMatchObject({
      activeProviderId: null,
      remoteConsent: false,
    });
  });
});

describe('schema v8 backups', () => {
  it('are accepted, upgraded and keep AI conversations and their applied suggestions', async () => {
    const parsed = await parseSnapshot(JSON.parse(JSON.stringify(v8)));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(v8.schemaVersion).toBe(8);
    expect(parsed.summary).toMatchObject({
      aiProviders: 1,
      aiConversations: 1,
      aiMessages: 2,
      aiMemories: 1,
      achievementUnlocks: 0,
      notifications: 0,
      bosses: 0,
      shopItems: 0,
    });
    expect(parsed.snapshot.tables.quests.every((quest) => quest.bossId === null)).toBe(true);

    const storage = new MemoryStorage();
    await importSnapshot(storage, parsed.snapshot);
    const messages = await storage.getAll('aiMessages');
    expect(
      messages.flatMap((message) => message.actions.map((action) => action.status)).sort(),
    ).toEqual(['applied', 'pending']);
    // Work done before achievements existed counts toward them after the upgrade.
    const earned = await evaluateAchievements(storage, T0);
    expect(earned.map((item) => item.id)).toContain('quests-1');
  });
});

describe('schema v9 backups', () => {
  it('are accepted, upgraded and keep achievements, the boss, the challenge and the inventory', async () => {
    const parsed = await parseSnapshot(JSON.parse(JSON.stringify(v9)));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(v9.schemaVersion).toBe(9);
    expect(parsed.snapshot.schemaVersion).toBe(SCHEMA_VERSION);
    expect(parsed.summary).toMatchObject({
      achievementUnlocks: 2,
      notifications: 4,
      challenges: 1,
      bosses: 1,
      shopItems: 1,
      inventoryItems: 3,
    });
    // Settings written before `appearance` existed get its defaults.
    expect(parsed.snapshot.tables.settings[0]!.appearance).toEqual({
      customThemes: [],
      backdrop: 'interactive',
      dashboard: { order: [], hidden: [] },
    });

    const storage = new MemoryStorage();
    await importSnapshot(storage, parsed.snapshot);
    expect(await storage.get('characters', PLAYER_ID)).toMatchObject({
      totalXp: 280,
      credits: 126,
    });
    expect((await storage.getAll('bosses'))[0]!.defeatedAt).not.toBeNull();
    expect((await storage.getAll('challenges'))[0]!.completedAt).not.toBeNull();
    // Nothing already earned is paid again after the upgrade.
    expect(await evaluateAchievements(storage, T0)).toEqual([]);
    expect(await storage.get('characters', PLAYER_ID)).toMatchObject({ credits: 126 });
  });

  it('still detect tampering', async () => {
    const tampered = JSON.parse(JSON.stringify(v9));
    tampered.tables.characters[0].credits = 99_999;
    expect(await parseSnapshot(tampered)).toMatchObject({ ok: false, error: 'checksum-mismatch' });
  });
});
