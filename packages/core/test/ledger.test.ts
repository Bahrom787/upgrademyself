import { describe, expect, it } from 'vitest';
import {
  awardCredits,
  awardXp,
  deriveLedgerStats,
  MemoryStorage,
  PLAYER_ID,
  playerSnapshot,
  ProfileNotInitializedError,
  getSettings,
  reverseCredits,
  reverseXp,
  saveSettings,
  type AwardXpInput,
} from '../src';
import { freshProfile, ledgerSum, T0 } from './helpers';

const award = (overrides: Partial<AwardXpInput> = {}): AwardXpInput => ({
  amount: 100,
  sourceKind: 'manual',
  sourceId: null,
  idempotencyKey: 'k1',
  attribute: null,
  classId: null,
  note: 'test',
  now: T0,
  ...overrides,
});

describe('XP ledger', () => {
  it('awards XP and updates the cached total', async () => {
    const storage = await freshProfile();
    const change = await storage.transaction((tx) => awardXp(tx, award()));
    expect(change.duplicate).toBe(false);
    expect(change.after.totalXp).toBe(100);
    expect((await storage.get('characters', PLAYER_ID))?.totalXp).toBe(100);
  });

  it('never awards twice for the same idempotency key', async () => {
    const storage = await freshProfile();
    await storage.transaction((tx) => awardXp(tx, award()));
    const again = await storage.transaction((tx) => awardXp(tx, award({ amount: 999 })));
    expect(again.duplicate).toBe(true);
    expect(again.levelDelta).toBe(0);
    expect((await storage.get('characters', PLAYER_ID))?.totalXp).toBe(100);
    expect(await storage.getAll('xpTransactions')).toHaveLength(1);
  });

  it('reports several level-ups from a single award', async () => {
    const storage = await freshProfile();
    const change = await storage.transaction((tx) => awardXp(tx, award({ amount: 8000 })));
    expect(change.before.level).toBe(1);
    expect(change.after.level).toBe(4); // 1000 + 2549 + 4407 = 7956
    expect(change.levelDelta).toBe(3);
    expect(change.after.xpIntoLevel).toBe(44);
  });

  it('reports a rank change when crossing level 10', async () => {
    const storage = await freshProfile();
    await saveSettings(
      storage,
      { progression: { xpBase: 100, xpExponent: 0, skillPointsPerLevel: 1 } },
      T0,
    );
    const change = await storage.transaction((tx) => awardXp(tx, award({ amount: 900 })));
    expect(change.after.level).toBe(10);
    expect(change.rankBefore.id).toBe('E');
    expect(change.rankAfter.id).toBe('D');
  });

  it('reverses an award exactly once', async () => {
    const storage = await freshProfile();
    const first = await storage.transaction((tx) => awardXp(tx, award({ amount: 1200 })));
    const undo = await storage.transaction((tx) => reverseXp(tx, first.transaction.id, T0));
    expect(undo.levelDelta).toBe(-1);
    expect(undo.after.totalXp).toBe(0);

    const again = await storage.transaction((tx) => reverseXp(tx, first.transaction.id, T0));
    expect(again.duplicate).toBe(true);
    expect((await storage.get('characters', PLAYER_ID))?.totalXp).toBe(0);
    expect(await storage.getAll('xpTransactions')).toHaveLength(2);
    expect((await ledgerSum(storage)).xp).toBe(0);
  });

  it('refuses to reverse a reversal', async () => {
    const storage = await freshProfile();
    const first = await storage.transaction((tx) => awardXp(tx, award()));
    const undo = await storage.transaction((tx) => reverseXp(tx, first.transaction.id, T0));
    await expect(
      storage.transaction((tx) => reverseXp(tx, undo.transaction.id, T0)),
    ).rejects.toThrow('cannot be reversed');
  });

  it('rejects invalid amounts and leaves nothing behind', async () => {
    const storage = await freshProfile();
    for (const amount of [-1, 1.5, Number.NaN]) {
      await expect(storage.transaction((tx) => awardXp(tx, award({ amount })))).rejects.toThrow(
        RangeError,
      );
    }
    expect(await storage.getAll('xpTransactions')).toHaveLength(0);
  });

  it('requires an initialized profile', async () => {
    const storage = new MemoryStorage();
    await expect(storage.transaction((tx) => awardXp(tx, award()))).rejects.toBeInstanceOf(
      ProfileNotInitializedError,
    );
  });
});

describe('currency ledger', () => {
  it('awards, deduplicates and reverses credits', async () => {
    const storage = await freshProfile();
    const input = {
      amount: 40,
      sourceKind: 'manual' as const,
      sourceId: null,
      idempotencyKey: 'c1',
      note: '',
      now: T0,
    };
    const first = await storage.transaction((tx) => awardCredits(tx, input));
    const dup = await storage.transaction((tx) => awardCredits(tx, input));
    expect(first.balance).toBe(40);
    expect(dup.duplicate).toBe(true);

    const undo = await storage.transaction((tx) => reverseCredits(tx, first.transaction.id, T0));
    expect(undo.balance).toBe(0);
    const undoAgain = await storage.transaction((tx) =>
      reverseCredits(tx, first.transaction.id, T0),
    );
    expect(undoAgain.duplicate).toBe(true);
    expect((await ledgerSum(storage)).credits).toBe(0);
  });
});

describe('derived stats', () => {
  it('nets out reversals per attribute and class', async () => {
    const storage = await freshProfile();
    const a = await storage.transaction((tx) =>
      awardXp(tx, award({ idempotencyKey: 'a', amount: 120, attribute: 'logic', classId: 'c1' })),
    );
    await storage.transaction((tx) =>
      awardXp(tx, award({ idempotencyKey: 'b', amount: 80, attribute: 'logic' })),
    );
    await storage.transaction((tx) =>
      awardXp(tx, award({ idempotencyKey: 'c', amount: 50, attribute: 'focus', classId: 'c1' })),
    );
    await storage.transaction((tx) => reverseXp(tx, a.transaction.id, T0));

    const stats = deriveLedgerStats(await storage.getAll('xpTransactions'));
    expect(stats.total).toBe(130);
    expect(stats.byAttribute).toEqual({ logic: 80, focus: 50 });
    expect(stats.byClass).toEqual({ c1: 50 });
  });

  it('derives skill points from the level', async () => {
    const storage = await freshProfile();
    await storage.transaction((tx) => awardXp(tx, award({ amount: 8000 })));
    const character = await storage.get('characters', PLAYER_ID);
    const snapshot = playerSnapshot(character!, await getSettings(storage));
    expect(snapshot.progress.level).toBe(4);
    expect(snapshot.skillPoints).toEqual({ earned: 3, spent: 0, available: 3 });
    expect(snapshot.rank.id).toBe('E');
    expect(snapshot.nextRank?.id).toBe('D');
  });
});
