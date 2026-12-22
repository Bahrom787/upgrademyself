import 'fake-indexeddb/auto';
import {
  completeQuest,
  createQuest,
  exportSnapshot,
  initializeProfile,
  PLAYER_ID,
  undoCompletion,
  type QuestInput,
} from '@system/core';
import { runStorageContract } from '@system/core/testing';
import Dexie from 'dexie';
import { describe, expect, it } from 'vitest';
import { deleteDatabase, IndexedDbStorage, openStorage } from '../src';

let counter = 0;
const uniqueName = (): string => `test-db-${(counter += 1)}`;

runStorageContract('IndexedDbStorage', async () => {
  const storage = new IndexedDbStorage(uniqueName());
  await storage.open();
  return storage;
});

const T0 = new Date('2026-03-10T05:00:00Z');
const input: QuestInput = {
  title: 'Write the storage layer',
  description: '',
  category: 'SYSTEM',
  type: 'project',
  difficulty: 'hard',
  priority: 'high',
  status: 'available',
  xpReward: 200,
  creditReward: 40,
  attribute: 'technical',
  classId: null,
  subtasks: [],
  tags: [],
  notes: '',
  deadline: null,
  estimateMinutes: 120,
  recurrence: 'none',
};

describe('IndexedDbStorage with the real engines', () => {
  it('keeps data after the database is closed and reopened', async () => {
    const name = uniqueName();
    const first = new IndexedDbStorage(name);
    await first.open();
    await initializeProfile(first, T0);
    const quest = await createQuest(first, input, T0);
    await completeQuest(first, quest.id, T0);
    first.close();

    const second = new IndexedDbStorage(name);
    await second.open();
    expect(await second.get('characters', PLAYER_ID)).toMatchObject({ totalXp: 200, credits: 40 });
    expect((await second.get('quests', quest.id))?.status).toBe('completed');
    second.close();
    await deleteDatabase(name);
  });

  it('rewards a quest once even when completions race', async () => {
    const storage = new IndexedDbStorage(uniqueName());
    await storage.open();
    await initializeProfile(storage, T0);
    const quest = await createQuest(storage, input, T0);

    const results = await Promise.all(
      Array.from({ length: 5 }, () => completeQuest(storage, quest.id, T0)),
    );
    expect(results.filter((item) => item.outcome === 'completed')).toHaveLength(1);
    expect((await storage.get('characters', PLAYER_ID))?.totalXp).toBe(200);
    expect(await storage.getAll('xpTransactions')).toHaveLength(1);
    storage.close();
  });

  it('completes, undoes and exports consistently', async () => {
    const storage = new IndexedDbStorage(uniqueName());
    await storage.open();
    await initializeProfile(storage, T0);
    const quest = await createQuest(storage, input, T0);
    const done = await completeQuest(storage, quest.id, T0);
    await undoCompletion(storage, done.completion.id, T0);

    const snapshot = await exportSnapshot(storage, T0);
    expect(snapshot.tables.xpTransactions).toHaveLength(2);
    expect(snapshot.tables.characters[0]).toMatchObject({ totalXp: 0, credits: 0 });
    expect(snapshot.checksum).toMatch(/^[0-9a-f]{64}$/);
    storage.close();
  });
});

describe('openStorage', () => {
  it('opens IndexedDB when available', async () => {
    const opened = await openStorage(uniqueName());
    expect(opened.kind).toBe('indexeddb');
    opened.storage.close();
  });
});

describe('migration from schema v1', () => {
  it('upgrades a database created by 0.1.0 without losing data', async () => {
    const name = uniqueName();

    // Recreate the version-1 database exactly as 0.1.0 defined it.
    const legacy = new Dexie(name);
    legacy.version(1).stores({
      characters: 'id',
      classes: 'id',
      quests: 'id, status, type',
      questCompletions: 'id, questId, xpTransactionId, &activeKey',
      xpTransactions: 'id, createdAt, &idempotencyKey',
      currencyTransactions: 'id, createdAt, &idempotencyKey',
      settings: 'id',
    });
    await legacy.open();
    const iso = T0.toISOString();
    await legacy.table('characters').put({
      id: PLAYER_ID,
      name: 'Bahrom',
      nickname: '',
      avatarId: 'sigil-1',
      title: '',
      primaryClassId: null,
      classIds: [],
      totalXp: 200,
      credits: 40,
      skillPointsSpent: 0,
      createdAt: iso,
      updatedAt: iso,
    });
    await legacy.table('quests').put({
      id: 'q1',
      ...input,
      status: 'completed',
      lastCompletedPeriod: null,
      completedAt: iso,
      createdAt: iso,
      updatedAt: iso,
    });
    await legacy.table('quests').put({
      id: 'q2',
      ...input,
      title: 'Still open',
      status: 'available',
      lastCompletedPeriod: null,
      completedAt: null,
      createdAt: iso,
      updatedAt: iso,
    });
    await legacy.table('xpTransactions').put({
      id: 'x1',
      amount: 200,
      sourceKind: 'quest',
      sourceId: 'q1',
      idempotencyKey: 'quest-completion:c1',
      attribute: 'technical',
      classId: null,
      reversesId: null,
      reversedById: null,
      note: input.title,
      createdAt: iso,
    });
    legacy.close();

    const storage = new IndexedDbStorage(name);
    await storage.open();
    await initializeProfile(storage, T0);

    expect(await storage.get('characters', PLAYER_ID)).toMatchObject({
      name: 'Bahrom',
      totalXp: 200,
    });
    expect((await storage.get('quests', 'q1'))?.skillIds).toEqual([]);
    expect((await storage.get('xpTransactions', 'x1'))?.skillIds).toEqual([]);
    expect(await storage.getAll('skills')).toEqual([]);
    expect(await storage.get('quests', 'q2')).toMatchObject({
      goalId: null,
      projectId: null,
      campaignId: null,
      stageId: null,
    });
    expect(await storage.getAll('goals')).toEqual([]);
    expect(await storage.getAll('campaigns')).toEqual([]);
    expect(await storage.getAll('habits')).toEqual([]);
    expect(await storage.getAll('focusSessions')).toEqual([]);
    expect(await storage.getAll('calendarEvents')).toEqual([]);
    expect(await storage.getAll('projectItems')).toEqual([]);
    expect(await storage.getAll('books')).toEqual([]);
    expect(await storage.getAll('journalEntries')).toEqual([]);
    expect(await storage.getAll('upgradePurchases')).toEqual([]);
    expect(await storage.getAll('aiMessages')).toEqual([]);
    expect(await storage.getAll('inventoryItems')).toEqual([]);
    expect((await storage.get('quests', 'q2'))?.bossId).toBeNull();
    expect((await storage.get('characters', PLAYER_ID))?.cosmetics).toEqual({
      titleId: null,
      frameId: null,
      accentId: null,
      specializationId: null,
    });

    // The new engines run on the upgraded data.
    const done = await completeQuest(storage, 'q2', T0);
    expect(done.outcome).toBe('completed');
    expect((await storage.get('characters', PLAYER_ID))?.totalXp).toBe(400);
    storage.close();
    await deleteDatabase(name);
  });
});
