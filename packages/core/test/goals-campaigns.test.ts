import { describe, expect, it } from 'vitest';
import {
  achieveGoal,
  blankCampaign,
  CAMPAIGN_IDEAS,
  campaignProgress,
  CampaignNotReadyError,
  completeCampaign,
  completeQuest,
  createCampaign,
  createGoal,
  createQuest,
  createSkill,
  deleteCampaign,
  deleteGoal,
  deriveSkillXp,
  GoalCycleError,
  goalProgress,
  PLAYER_ID,
  reopenCampaign,
  reopenGoal,
  roadToChina,
  setGoalStatus,
  starterGoals,
  STARTER_GOAL_COUNT,
  toggleStage,
  undoCompletion,
  updateCampaign,
  updateGoal,
  type GoalInput,
  type StorageAdapter,
} from '../src';
import { freshProfile, ledgerSum, questInput, T0 } from './helpers';

const goalInput = (overrides: Partial<GoalInput> = {}): GoalInput => ({
  title: 'Подготовиться к SAT',
  description: '',
  horizon: 'yearly',
  area: 'learning',
  priority: 'high',
  metric: '1500+ на пробном тесте',
  deadline: null,
  parentId: null,
  milestones: [],
  xpReward: 500,
  creditReward: 100,
  result: '',
  ...overrides,
});

async function progressOf(storage: StorageAdapter, goalId: string) {
  const goals = await storage.getAll('goals');
  return goalProgress(
    goals.find((g) => g.id === goalId)!,
    await storage.getAll('quests'),
    goals,
  );
}

describe('goals', () => {
  it('derives progress from milestones, linked quests and sub-goals', async () => {
    const storage = await freshProfile();
    const goal = await createGoal(
      storage,
      goalInput({
        milestones: [
          { id: 'm1', title: 'Диагностический тест', done: true },
          { id: 'm2', title: 'Пробный экзамен', done: false },
        ],
      }),
      T0,
    );
    const quest = await createQuest(storage, questInput({ goalId: goal.id }), T0);
    const sub = await createGoal(storage, goalInput({ title: 'Алгебра', parentId: goal.id }), T0);
    expect(await progressOf(storage, goal.id)).toMatchObject({ done: 1, total: 4, fraction: 0.25 });

    await completeQuest(storage, quest.id, T0);
    await achieveGoal(storage, sub.id, T0);
    expect(await progressOf(storage, goal.id)).toMatchObject({ done: 3, total: 4 });

    // A goal with nothing attached is 0 % until achieved.
    expect(await progressOf(storage, sub.id)).toMatchObject({ total: 0, fraction: 1 });
  });

  it('rewards achievement once and takes the reward back on reopen', async () => {
    const storage = await freshProfile();
    const goal = await createGoal(storage, goalInput(), T0);

    const first = await achieveGoal(storage, goal.id, T0);
    expect(first).toMatchObject({ outcome: 'achieved', goal: { status: 'achieved' } });
    expect((await achieveGoal(storage, goal.id, T0)).outcome).toBe('duplicate');
    expect(await ledgerSum(storage)).toEqual({ xp: 500, credits: 100 });
    expect((await storage.getAll('xpTransactions'))[0]).toMatchObject({ sourceKind: 'goal' });

    expect((await reopenGoal(storage, goal.id, T0)).outcome).toBe('reopened');
    expect((await reopenGoal(storage, goal.id, T0)).outcome).toBe('duplicate');
    expect(await ledgerSum(storage)).toEqual({ xp: 0, credits: 0 });

    await achieveGoal(storage, goal.id, T0);
    expect(await storage.get('characters', PLAYER_ID)).toMatchObject({
      totalXp: 500,
      credits: 100,
    });
  });

  it('can be paused and archived, but achievement only goes through achieveGoal', async () => {
    const storage = await freshProfile();
    const goal = await createGoal(storage, goalInput(), T0);
    expect((await setGoalStatus(storage, goal.id, 'paused', T0)).status).toBe('paused');
    await achieveGoal(storage, goal.id, T0);
    expect((await setGoalStatus(storage, goal.id, 'archived', T0)).status).toBe('achieved');
  });

  it('rejects parent loops and drops unknown parents', async () => {
    const storage = await freshProfile();
    const a = await createGoal(storage, goalInput({ title: 'A' }), T0);
    const b = await createGoal(storage, goalInput({ title: 'B', parentId: a.id }), T0);
    await expect(updateGoal(storage, a.id, { parentId: b.id }, T0)).rejects.toBeInstanceOf(
      GoalCycleError,
    );
    await expect(updateGoal(storage, a.id, { parentId: a.id }, T0)).rejects.toBeInstanceOf(
      GoalCycleError,
    );
    expect((await updateGoal(storage, b.id, { parentId: 'ghost' }, T0)).parentId).toBeNull();
    expect((await createGoal(storage, goalInput({ parentId: 'ghost' }), T0)).parentId).toBeNull();
  });

  it('deleting a goal detaches quests, sub-goals and campaigns, keeping rewards', async () => {
    const storage = await freshProfile();
    const goal = await createGoal(storage, goalInput(), T0);
    const quest = await createQuest(storage, questInput({ goalId: goal.id }), T0);
    const sub = await createGoal(storage, goalInput({ title: 'Sub', parentId: goal.id }), T0);
    const campaign = await createCampaign(storage, { ...roadToChina('ru'), goalId: goal.id }, T0);
    await achieveGoal(storage, goal.id, T0);
    await deleteGoal(storage, goal.id, T0);

    expect((await storage.get('quests', quest.id))?.goalId).toBeNull();
    expect((await storage.get('goals', sub.id))?.parentId).toBeNull();
    expect((await storage.get('campaigns', campaign.id))?.goalId).toBeNull();
    expect((await ledgerSum(storage)).xp).toBe(500);
  });

  it('offers the starter goals of the specification in every language', () => {
    expect(STARTER_GOAL_COUNT).toBe(10);
    expect(starterGoals('ru')[0]?.title).toBe('Подготовиться к SAT');
    expect(starterGoals('en')[2]?.title).toBe('Enter a suitable university in China');
    expect(starterGoals('uz')).toHaveLength(10);
  });
});

describe('campaigns', () => {
  it('ROAD TO CHINA has the 12 stages of the specification and no built-in facts', () => {
    const template = roadToChina('ru');
    const stages = template.chapters.flatMap((chapter) => chapter.stages);
    expect(template.title).toBe('ROAD TO CHINA');
    expect(template.chapters).toHaveLength(5);
    expect(stages).toHaveLength(12);
    expect(new Set(stages.map((stage) => stage.id)).size).toBe(12);
    // Requirements are questions to answer from official sources — never pre-filled.
    expect(template.requirements).toHaveLength(8);
    expect(template.requirements.every((row) => row.value === '' && row.source === '')).toBe(true);
    expect(template.requirements[0]?.label).toContain('Tsinghua University');
    expect(roadToChina('en').chapters[1]?.stages[1]?.title).toBe('Prepare for IELTS');
    expect(CAMPAIGN_IDEAS).toHaveLength(10);
    expect(blankCampaign('Karate Journey', 'Глава 1').chapters).toHaveLength(1);
  });

  it('a quest moves its stage and the campaign forward', async () => {
    const storage = await freshProfile();
    const campaign = await createCampaign(storage, roadToChina('ru'), T0);
    const stage = campaign.chapters[1]!.stages[0]!; // SAT
    const quests = await Promise.all(
      ['Пробный SAT', 'Разбор ошибок'].map((title) =>
        createQuest(storage, questInput({ title, campaignId: campaign.id, stageId: stage.id }), T0),
      ),
    );
    const view = async () => campaignProgress(campaign, await storage.getAll('quests'));
    const stageView = async () => (await view()).stages.find((s) => s.stage.id === stage.id)!;

    expect(await view()).toMatchObject({ done: 0, total: 12, fraction: 0 });
    await completeQuest(storage, quests[0]!.id, T0);
    expect(await stageView()).toMatchObject({ fraction: 0.5, passed: false });
    const done = await completeQuest(storage, quests[1]!.id, T0);
    expect(await stageView()).toMatchObject({ fraction: 1, passed: true });
    expect((await view()).done).toBe(1);

    await undoCompletion(storage, done.completion.id, T0);
    expect(await stageView()).toMatchObject({ passed: false });
  });

  it('one SAT quest raises character XP, skill XP and campaign progress together', async () => {
    const storage = await freshProfile();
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
    const goal = await createGoal(storage, goalInput(), T0);
    const campaign = await createCampaign(storage, roadToChina('ru'), T0);
    const stage = campaign.chapters[1]!.stages[0]!;
    const quest = await createQuest(
      storage,
      questInput({
        title: 'Пробный SAT',
        xpReward: 200,
        skillIds: [skill.id],
        goalId: goal.id,
        campaignId: campaign.id,
        stageId: stage.id,
      }),
      T0,
    );
    await completeQuest(storage, quest.id, T0);

    expect((await storage.get('characters', PLAYER_ID))?.totalXp).toBe(200);
    expect(deriveSkillXp(await storage.getAll('xpTransactions'))[skill.id]).toBe(200);
    expect(await progressOf(storage, goal.id)).toMatchObject({ done: 1, total: 1 });
    expect(campaignProgress(campaign, await storage.getAll('quests')).done).toBe(1);
  });

  it('stages without quests are ticked by hand; loose quests are listed separately', async () => {
    const storage = await freshProfile();
    let campaign = await createCampaign(storage, roadToChina('ru'), T0);
    const stage = campaign.chapters[0]!.stages[0]!;
    await createQuest(storage, questInput({ campaignId: campaign.id }), T0);

    campaign = await toggleStage(storage, campaign.id, stage.id, T0);
    const progress = campaignProgress(campaign, await storage.getAll('quests'));
    expect(progress.done).toBe(1);
    expect(progress.looseQuests).toHaveLength(1);
    campaign = await toggleStage(storage, campaign.id, stage.id, T0);
    expect(campaignProgress(campaign, []).done).toBe(0);
  });

  it('can only be completed when every stage is passed, and rewards once', async () => {
    const storage = await freshProfile();
    const campaign = await createCampaign(storage, roadToChina('ru'), T0);
    await expect(completeCampaign(storage, campaign.id, T0)).rejects.toBeInstanceOf(
      CampaignNotReadyError,
    );
    expect(await ledgerSum(storage)).toEqual({ xp: 0, credits: 0 });

    for (const chapter of campaign.chapters) {
      for (const stage of chapter.stages) await toggleStage(storage, campaign.id, stage.id, T0);
    }
    const result = await completeCampaign(storage, campaign.id, T0);
    expect(result).toMatchObject({ outcome: 'completed', campaign: { status: 'completed' } });
    expect(result.xp?.after.level).toBeGreaterThan(1);
    expect((await completeCampaign(storage, campaign.id, T0)).outcome).toBe('duplicate');
    expect(await ledgerSum(storage)).toEqual({ xp: 5000, credits: 1000 });

    expect((await reopenCampaign(storage, campaign.id, T0)).outcome).toBe('reopened');
    expect(await ledgerSum(storage)).toEqual({ xp: 0, credits: 0 });
  });

  it('refuses to complete an empty campaign', async () => {
    const storage = await freshProfile();
    const empty = await createCampaign(storage, blankCampaign('Reading Journey', 'Глава 1'), T0);
    await expect(completeCampaign(storage, empty.id, T0)).rejects.toBeInstanceOf(
      CampaignNotReadyError,
    );
  });

  it('keeps quests when their stage or campaign is removed', async () => {
    const storage = await freshProfile();
    const campaign = await createCampaign(storage, roadToChina('ru'), T0);
    const stage = campaign.chapters[0]!.stages[0]!;
    const quest = await createQuest(
      storage,
      questInput({ campaignId: campaign.id, stageId: stage.id }),
      T0,
    );

    await updateCampaign(storage, campaign.id, { chapters: campaign.chapters.slice(1) }, T0);
    expect(await storage.get('quests', quest.id)).toMatchObject({
      campaignId: campaign.id,
      stageId: null,
    });
    await deleteCampaign(storage, campaign.id, T0);
    expect(await storage.get('quests', quest.id)).toMatchObject({
      campaignId: null,
      stageId: null,
    });
  });

  it('stores user-entered requirements with their source', async () => {
    const storage = await freshProfile();
    const campaign = await createCampaign(storage, roadToChina('ru'), T0);
    const [first, ...rest] = campaign.requirements;
    const saved = await updateCampaign(
      storage,
      campaign.id,
      {
        requirements: [
          { ...first!, value: 'уточнить', source: 'https://example.edu', checkedAt: '2026-12-22' },
          ...rest,
        ],
      },
      T0,
    );
    expect(saved.requirements[0]).toMatchObject({ source: 'https://example.edu' });
    await expect(updateCampaign(storage, campaign.id, { title: '' }, T0)).rejects.toThrow();
  });
});
