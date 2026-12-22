/**
 * Behavioural contract every StorageAdapter must satisfy.
 * Run it against each adapter: `runStorageContract('name', () => new Adapter())`.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Quest, XpTransaction } from '../model';
import { UniqueConstraintError, type StorageAdapter } from '../ports';

const ISO = '2026-01-05T08:00:00.000Z';

function quest(id: string, overrides: Partial<Quest> = {}): Quest {
  return {
    id,
    title: `Quest ${id}`,
    description: '',
    category: '',
    type: 'side',
    difficulty: 'normal',
    priority: 'medium',
    status: 'available',
    xpReward: 50,
    creditReward: 10,
    attribute: null,
    classId: null,
    skillIds: [],
    goalId: null,
    campaignId: null,
    stageId: null,
    projectId: null,
    bossId: null,
    subtasks: [],
    tags: [],
    notes: '',
    deadline: null,
    estimateMinutes: null,
    recurrence: 'none',
    lastCompletedPeriod: null,
    completedAt: null,
    createdAt: ISO,
    updatedAt: ISO,
    ...overrides,
  };
}

function xp(id: string, idempotencyKey: string): XpTransaction {
  return {
    id,
    amount: 10,
    sourceKind: 'manual',
    sourceId: null,
    idempotencyKey,
    attribute: null,
    classId: null,
    skillIds: [],
    reversesId: null,
    reversedById: null,
    note: '',
    createdAt: ISO,
  };
}

export function runStorageContract(name: string, create: () => Promise<StorageAdapter>): void {
  describe(`StorageAdapter contract: ${name}`, () => {
    let storage: StorageAdapter;

    beforeEach(async () => {
      storage = await create();
    });
    afterEach(async () => {
      await storage.clear();
      storage.close();
    });

    it('stores, reads, overwrites and deletes records', async () => {
      await storage.put('quests', quest('a'));
      expect((await storage.get('quests', 'a'))?.title).toBe('Quest a');

      await storage.put('quests', quest('a', { title: 'Renamed' }));
      expect((await storage.get('quests', 'a'))?.title).toBe('Renamed');
      expect(await storage.getAll('quests')).toHaveLength(1);

      await storage.delete('quests', 'a');
      expect(await storage.get('quests', 'a')).toBeUndefined();
    });

    it('returns copies, not live references', async () => {
      const original = quest('a', { tags: ['x'] });
      await storage.put('quests', original);
      original.tags.push('mutated');
      const stored = await storage.get('quests', 'a');
      expect(stored?.tags).toEqual(['x']);
    });

    it('finds records by a secondary index', async () => {
      await storage.put('quests', quest('a', { status: 'available' }));
      await storage.put('quests', quest('b', { status: 'paused' }));
      await storage.put('quests', quest('c', { status: 'available' }));
      const found = await storage.findBy('quests', 'status', 'available');
      expect(found.map((item) => item.id).sort()).toEqual(['a', 'c']);
    });

    it('rejects duplicates on a unique index', async () => {
      await storage.put('xpTransactions', xp('1', 'same-key'));
      await expect(storage.put('xpTransactions', xp('2', 'same-key'))).rejects.toBeInstanceOf(
        UniqueConstraintError,
      );
      expect(await storage.getAll('xpTransactions')).toHaveLength(1);
    });

    it('allows rewriting a record that owns its unique key', async () => {
      await storage.put('xpTransactions', xp('1', 'key'));
      await storage.put('xpTransactions', { ...xp('1', 'key'), note: 'edited' });
      expect((await storage.get('xpTransactions', '1'))?.note).toBe('edited');
    });

    it('commits every write of a successful transaction', async () => {
      const result = await storage.transaction(async (tx) => {
        await tx.put('quests', quest('a'));
        await tx.put('quests', quest('b'));
        return (await tx.getAll('quests')).length;
      });
      expect(result).toBe(2);
      expect(await storage.getAll('quests')).toHaveLength(2);
    });

    it('rolls back every write when a transaction fails', async () => {
      await storage.put('quests', quest('kept'));
      await expect(
        storage.transaction(async (tx) => {
          await tx.put('quests', quest('lost'));
          await tx.delete('quests', 'kept');
          throw new Error('boom');
        }),
      ).rejects.toThrow('boom');
      const ids = (await storage.getAll('quests')).map((item) => item.id);
      expect(ids).toEqual(['kept']);
    });

    it('rolls back when a unique constraint fails mid-transaction', async () => {
      await storage.put('xpTransactions', xp('1', 'key'));
      await expect(
        storage.transaction(async (tx) => {
          await tx.put('quests', quest('lost'));
          await tx.put('xpTransactions', xp('2', 'key'));
        }),
      ).rejects.toBeInstanceOf(UniqueConstraintError);
      expect(await storage.getAll('quests')).toHaveLength(0);
    });

    it('clear() removes everything', async () => {
      await storage.put('quests', quest('a'));
      await storage.put('xpTransactions', xp('1', 'key'));
      await storage.clear();
      expect(await storage.getAll('quests')).toHaveLength(0);
      expect(await storage.getAll('xpTransactions')).toHaveLength(0);
    });
  });
}
