import { describe, expect, it } from 'vitest';
import {
  ACHIEVEMENTS,
  achievementStats,
  BossStillStandingError,
  buildAchievementViews,
  buildBossViews,
  buildChallengeViews,
  buyShopItem,
  CHALLENGE_TEMPLATES,
  challengeFromTemplate,
  ChallengeNotReachedError,
  claimChallenge,
  completeQuest,
  createBoss,
  createChallenge,
  createQuest,
  defeatBoss,
  deleteBoss,
  deleteNotifications,
  evaluateAchievements,
  finishFocusSession,
  InsufficientCreditsError,
  markNotificationsRead,
  notify,
  PLAYER_ID,
  refundInventoryItem,
  saveShopItem,
  undoCompletion,
  useInventoryItem,
  type ChallengeData,
  type StorageAdapter,
  notificationSchema,
} from '../src';
import { freshProfile, ledgerSum, questInput, T0 } from './helpers';

const TODAY = '2026-03-10';

async function challengeData(storage: StorageAdapter): Promise<ChallengeData> {
  return {
    completions: await storage.getAll('questCompletions'),
    focusSessions: await storage.getAll('focusSessions'),
    habitCompletions: await storage.getAll('habitCompletions'),
    readingSessions: await storage.getAll('readingSessions'),
    ledger: await storage.getAll('xpTransactions'),
    timeZone: 'Asia/Tashkent',
  };
}

async function doQuest(storage: StorageAdapter, overrides: Parameters<typeof questInput>[0] = {}) {
  const quest = await createQuest(storage, questInput(overrides), T0);
  return completeQuest(storage, quest.id, T0);
}

const character = async (storage: StorageAdapter) => (await storage.get('characters', PLAYER_ID))!;

describe('achievements', () => {
  it('have unique ids, three languages and sane targets', () => {
    expect(new Set(ACHIEVEMENTS.map((item) => item.id)).size).toBe(ACHIEVEMENTS.length);
    expect(ACHIEVEMENTS.every((item) => item.target > 0 && item.name.length === 3)).toBe(true);
  });

  it('are earned from what was done, once, with credits and a notification', async () => {
    const storage = await freshProfile();
    expect(await evaluateAchievements(storage, T0)).toEqual([]);

    await doQuest(storage, { creditReward: 0 });
    const earned = await evaluateAchievements(storage, T0);
    expect(earned.map((item) => item.id)).toEqual(['quests-1']);
    expect((await character(storage)).credits).toBe(10);
    expect(await storage.getAll('notifications')).toMatchObject([
      { kind: 'achievement', title: 'Первый квест', readAt: null },
    ]);

    // Evaluating again changes nothing.
    expect(await evaluateAchievements(storage, T0)).toEqual([]);
    expect((await character(storage)).credits).toBe(10);
    expect(await storage.getAll('achievementUnlocks')).toHaveLength(1);
  });

  it('are never taken back, even when the action is undone', async () => {
    const storage = await freshProfile();
    const done = await doQuest(storage, { creditReward: 0 });
    await evaluateAchievements(storage, T0);
    await undoCompletion(storage, done.completion!.id, T0);
    expect(await evaluateAchievements(storage, T0)).toEqual([]);
    const stats = await storage.transaction((tx) => achievementStats(tx));
    expect(stats.questsCompleted).toBe(0);
    const views = buildAchievementViews(stats, await storage.getAll('achievementUnlocks'), 'ru');
    expect(views.find((view) => view.def.id === 'quests-1')).toMatchObject({ current: 0 });
    expect(views.find((view) => view.def.id === 'quests-1')?.unlockedAt).not.toBeNull();
    expect((await character(storage)).credits).toBe(10);
  });

  it('show progress toward the next tier', async () => {
    const storage = await freshProfile();
    for (let index = 0; index < 3; index += 1) await doQuest(storage, { title: `Q${index}` });
    const stats = await storage.transaction((tx) => achievementStats(tx));
    const views = buildAchievementViews(stats, [], 'en');
    expect(views.find((view) => view.def.id === 'quests-10')).toMatchObject({
      current: 3,
      fraction: 0.3,
      description: 'Complete 10 quests.',
      unlockedAt: null,
    });
  });
});

describe('notifications', () => {
  it('only accept links that stay inside the app', () => {
    const base = {
      id: 'n1',
      kind: 'system' as const,
      title: 'Title',
      body: '',
      createdAt: '2026-12-22T10:00:00.000Z',
      readAt: null,
    };
    for (const link of ['', '/achievements', '/bosses']) {
      expect(notificationSchema.safeParse({ ...base, link }).success).toBe(true);
    }
    for (const link of ['javascript:alert(1)', 'https://example.com', '//example.com', 'x']) {
      expect(notificationSchema.safeParse({ ...base, link }).success).toBe(false);
    }
  });

  it('can be read, cleared and are trimmed to the most recent', async () => {
    const storage = await freshProfile();
    const first = await notify(storage, { kind: 'system', title: 'One' }, T0);
    await notify(storage, { kind: 'level', title: 'Two' }, new Date(T0.getTime() + 1000));
    await markNotificationsRead(storage, first.id, T0);
    expect(
      (await storage.getAll('notifications')).filter((item) => item.readAt === null),
    ).toHaveLength(1);
    await deleteNotifications(storage, null); // read ones only
    expect((await storage.getAll('notifications')).map((item) => item.title)).toEqual(['Two']);
    await markNotificationsRead(storage, null, T0);
    await deleteNotifications(storage, null);
    expect(await storage.getAll('notifications')).toHaveLength(0);
  });
});

describe('challenges', () => {
  it('count only what was done inside their days and pay once', async () => {
    const storage = await freshProfile();
    const challenge = await createChallenge(
      storage,
      {
        title: 'Two quests this week',
        metric: 'quests',
        target: 2,
        startDay: TODAY,
        endDay: '2026-03-16',
        xpReward: 100,
      },
      T0,
    );
    await doQuest(storage, { title: 'One' });
    await expect(
      claimChallenge(storage, challenge.id, await challengeData(storage), T0),
    ).rejects.toThrow(ChallengeNotReachedError);
    let [view] = buildChallengeViews(
      await storage.getAll('challenges'),
      await challengeData(storage),
      TODAY,
    );
    expect(view).toMatchObject({ progress: 1, fraction: 0.5, state: 'active', daysLeft: 7 });

    await doQuest(storage, { title: 'Two' });
    [view] = buildChallengeViews(
      await storage.getAll('challenges'),
      await challengeData(storage),
      TODAY,
    );
    expect(view?.state).toBe('reached');
    const before = (await character(storage)).totalXp;
    const claimed = await claimChallenge(storage, challenge.id, await challengeData(storage), T0);
    expect(claimed.xp?.transaction.amount).toBe(100);
    const again = await claimChallenge(storage, challenge.id, await challengeData(storage), T0);
    expect(again.xp).toBeNull();
    expect((await character(storage)).totalXp).toBe(before + 100);
    expect((await ledgerSum(storage)).xp).toBe(before + 100);
  });

  it('simply end when the days run out — nothing is taken', async () => {
    const storage = await freshProfile();
    await doQuest(storage);
    await createChallenge(
      storage,
      {
        title: 'Past',
        metric: 'focusMinutes',
        target: 60,
        startDay: '2026-03-01',
        endDay: '2026-03-05',
        xpReward: 50,
      },
      T0,
    );
    const xp = (await character(storage)).totalXp;
    const [view] = buildChallengeViews(
      await storage.getAll('challenges'),
      await challengeData(storage),
      TODAY,
    );
    expect(view).toMatchObject({ state: 'ended', progress: 0, daysLeft: 0 });
    expect((await character(storage)).totalXp).toBe(xp);
    await expect(
      createChallenge(
        storage,
        {
          title: 'Bad',
          metric: 'xp',
          target: 10,
          startDay: TODAY,
          endDay: '2026-03-01',
          xpReward: 0,
        },
        T0,
      ),
    ).rejects.toThrow(RangeError);
  });

  it('measure focus minutes and XP; the XP reward does not feed itself', async () => {
    const storage = await freshProfile();
    await finishFocusSession(
      storage,
      { runId: 'a', questId: null, plannedMinutes: 30, focusedMinutes: 30, startedAt: T0 },
      T0,
    );
    const focus = await createChallenge(
      storage,
      {
        title: 'Focus',
        metric: 'focusMinutes',
        target: 30,
        startDay: TODAY,
        endDay: TODAY,
        xpReward: 40,
      },
      T0,
    );
    const xpChallenge = await createChallenge(
      storage,
      { title: 'XP', metric: 'xp', target: 100, startDay: TODAY, endDay: TODAY, xpReward: 500 },
      T0,
    );
    await claimChallenge(storage, focus.id, await challengeData(storage), T0);
    // 30 XP from focus + 40 from the other challenge: 70, still short of 100.
    const views = buildChallengeViews(
      await storage.getAll('challenges'),
      await challengeData(storage),
      TODAY,
    );
    expect(views.find((view) => view.challenge.id === xpChallenge.id)).toMatchObject({
      progress: 70,
      state: 'active',
    });
    expect(challengeFromTemplate('quests-5', 'Five', TODAY)).toMatchObject({
      target: 5,
      endDay: '2026-03-16',
      xpReward: 100,
    });
    expect(challengeFromTemplate('nope', 'x', TODAY)).toBeNull();
    expect(CHALLENGE_TEMPLATES.every((item) => item.xpReward <= 500)).toBe(true);
  });
});

describe('boss battles', () => {
  it('take damage from linked completed quests and fall only at zero health', async () => {
    const storage = await freshProfile();
    const boss = await createBoss(
      storage,
      { name: 'SAT', description: '', maxHp: 150, deadline: '2026-05-02', sigil: 'gate' },
      T0,
    );
    await doQuest(storage, { title: 'Unrelated', xpReward: 500 });
    const first = await doQuest(storage, { title: 'Math section', xpReward: 100, bossId: boss.id });
    let [view] = buildBossViews(
      await storage.getAll('bosses'),
      await storage.getAll('quests'),
      TODAY,
    );
    expect(view).toMatchObject({ damage: 100, hp: 50, state: 'fighting', xpReward: 30 });
    await expect(defeatBoss(storage, boss.id, T0)).rejects.toThrow(BossStillStandingError);

    await doQuest(storage, { title: 'Reading section', xpReward: 80, bossId: boss.id });
    [view] = buildBossViews(await storage.getAll('bosses'), await storage.getAll('quests'), TODAY);
    expect(view).toMatchObject({ hp: 0, state: 'ready' });

    // Undoing a quest heals the boss again: damage is always derived.
    await undoCompletion(storage, first.completion!.id, T0);
    await expect(defeatBoss(storage, boss.id, T0)).rejects.toThrow(BossStillStandingError);
    const again = await createQuest(
      storage,
      questInput({ title: 'Math again', xpReward: 100, bossId: boss.id }),
      T0,
    );
    await completeQuest(storage, again.id, T0);

    const before = (await character(storage)).totalXp;
    const won = await defeatBoss(storage, boss.id, T0);
    expect(won.xp?.transaction.amount).toBe(30);
    expect((await defeatBoss(storage, boss.id, T0)).xp).toBeNull();
    expect((await character(storage)).totalXp).toBe(before + 30);
    [view] = buildBossViews(await storage.getAll('bosses'), await storage.getAll('quests'), TODAY);
    expect(view?.state).toBe('defeated');
    expect((await storage.getAll('notifications')).some((item) => item.kind === 'boss')).toBe(true);
  });

  it('leave without a penalty when their day passes; deleting keeps quests and XP', async () => {
    const storage = await freshProfile();
    const boss = await createBoss(
      storage,
      { name: 'Olympiad', description: '', maxHp: 1000, deadline: '2026-03-01', sigil: 'tower' },
      T0,
    );
    const done = await doQuest(storage, { xpReward: 80, bossId: boss.id });
    const xp = (await character(storage)).totalXp;
    const [view] = buildBossViews(
      await storage.getAll('bosses'),
      await storage.getAll('quests'),
      TODAY,
    );
    expect(view?.state).toBe('left');
    await deleteBoss(storage, boss.id, T0);
    expect((await storage.get('quests', done.quest.id))?.bossId).toBeNull();
    expect((await character(storage)).totalXp).toBe(xp);
  });
});

describe('reward shop', () => {
  it('sells rewards for credits, never below zero, and refunds unused ones', async () => {
    const storage = await freshProfile();
    const item = await saveShopItem(
      storage,
      null,
      { name: 'An episode', description: '', price: 30 },
      T0,
    );
    await expect(buyShopItem(storage, item.id, T0)).rejects.toThrow(InsufficientCreditsError);
    expect(await storage.getAll('inventoryItems')).toHaveLength(0);

    await doQuest(storage, { creditReward: 50 });
    const owned = await buyShopItem(storage, item.id, T0);
    expect((await character(storage)).credits).toBe(20);
    await expect(buyShopItem(storage, item.id, T0)).rejects.toThrow(InsufficientCreditsError);
    expect((await ledgerSum(storage)).credits).toBe(20);

    const refunded = await refundInventoryItem(storage, owned.id, T0);
    expect(refunded.refundedAt).not.toBeNull();
    expect((await character(storage)).credits).toBe(50);
    // A refund works once; a used reward cannot be refunded.
    await refundInventoryItem(storage, owned.id, T0);
    expect((await character(storage)).credits).toBe(50);
    const second = await buyShopItem(storage, item.id, T0);
    await useInventoryItem(storage, second.id, T0);
    await refundInventoryItem(storage, second.id, T0);
    expect((await character(storage)).credits).toBe(20);
    // XP is untouched by any of this.
    expect((await character(storage)).totalXp).toBe(80);
  });

  it('validates prices', async () => {
    const storage = await freshProfile();
    await expect(
      saveShopItem(storage, null, { name: 'Free', description: '', price: 0 }, T0),
    ).rejects.toThrow();
    await expect(
      saveShopItem(storage, null, { name: '', description: '', price: 5 }, T0),
    ).rejects.toThrow();
  });
});
