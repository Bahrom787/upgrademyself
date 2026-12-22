/**
 * Campaign Engine: a long-term goal told as a story of chapters and stages.
 * A stage with quests is passed when all of them are done; a stage without quests is
 * ticked off by hand. The campaign's reward is granted once, when the user completes it.
 */
import {
  campaignInputSchema,
  campaignSchema,
  type Campaign,
  type CampaignInput,
  type CampaignStatus,
  type Quest,
  type Stage,
} from '../model';
import type { StorageAdapter } from '../ports';
import { questCounted, type Progress } from '../goals/service';
import {
  awardCredits,
  awardXp,
  reverseCredits,
  reverseXp,
  type XpChange,
} from '../progression/ledger';
import { newId } from '../time';

export class CampaignNotFoundError extends Error {
  constructor(id: string) {
    super(`Campaign ${id} not found`);
    this.name = 'CampaignNotFoundError';
  }
}

export class CampaignNotReadyError extends Error {
  constructor() {
    super('Every stage must be passed before the campaign can be completed');
    this.name = 'CampaignNotReadyError';
  }
}

export interface StageProgress {
  stage: Stage;
  chapterId: string;
  quests: Quest[];
  /** 0…1 */
  fraction: number;
  passed: boolean;
}

export interface CampaignProgress extends Progress {
  stages: StageProgress[];
  /** Quests linked to the campaign but to none of its stages. */
  looseQuests: Quest[];
}

export function campaignProgress(campaign: Campaign, quests: readonly Quest[]): CampaignProgress {
  const linked = quests.filter(
    (quest) => quest.campaignId === campaign.id && quest.status !== 'archived',
  );
  const stageIds = new Set<string>();
  const stages: StageProgress[] = [];

  for (const chapter of campaign.chapters) {
    for (const stage of chapter.stages) {
      stageIds.add(stage.id);
      const own = linked.filter((quest) => quest.stageId === stage.id);
      const fraction = stage.done
        ? 1
        : own.length > 0
          ? own.filter(questCounted).length / own.length
          : 0;
      stages.push({ stage, chapterId: chapter.id, quests: own, fraction, passed: fraction >= 1 });
    }
  }

  const done = stages.filter((item) => item.passed).length;
  const fraction =
    stages.length === 0
      ? campaign.status === 'completed'
        ? 1
        : 0
      : stages.reduce((sum, item) => sum + item.fraction, 0) / stages.length;
  return {
    done,
    total: stages.length,
    fraction,
    stages,
    looseQuests: linked.filter((quest) => !quest.stageId || !stageIds.has(quest.stageId)),
  };
}

export async function createCampaign(
  storage: StorageAdapter,
  input: CampaignInput,
  now: Date,
): Promise<Campaign> {
  const iso = now.toISOString();
  const campaign: Campaign = campaignSchema.parse({
    ...campaignInputSchema.parse(input),
    id: newId(),
    status: 'active',
    completedAt: null,
    xpTransactionId: null,
    currencyTransactionId: null,
    createdAt: iso,
    updatedAt: iso,
  });
  await storage.put('campaigns', campaign);
  return campaign;
}

export async function updateCampaign(
  storage: StorageAdapter,
  id: string,
  patch: Partial<CampaignInput> | ((current: Campaign) => Partial<CampaignInput>),
  now: Date,
): Promise<Campaign> {
  return storage.transaction(async (tx) => {
    const current = await tx.get('campaigns', id);
    if (!current) throw new CampaignNotFoundError(id);
    const changes = campaignInputSchema
      .partial()
      .parse(typeof patch === 'function' ? patch(current) : patch);
    const next: Campaign = campaignSchema.parse({
      ...current,
      ...changes,
      updatedAt: now.toISOString(),
    });
    await tx.put('campaigns', next);

    // Quests that pointed at a removed stage stay in the campaign, without a stage.
    const stageIds = new Set(next.chapters.flatMap((chapter) => chapter.stages.map((s) => s.id)));
    for (const quest of await tx.getAll('quests')) {
      if (quest.campaignId === id && quest.stageId && !stageIds.has(quest.stageId)) {
        await tx.put('quests', { ...quest, stageId: null, updatedAt: now.toISOString() });
      }
    }
    return next;
  });
}

/** Ticks a stage by hand. */
export async function toggleStage(
  storage: StorageAdapter,
  campaignId: string,
  stageId: string,
  now: Date,
): Promise<Campaign> {
  return updateCampaign(
    storage,
    campaignId,
    (current) => ({
      chapters: current.chapters.map((chapter) => ({
        ...chapter,
        stages: chapter.stages.map((stage) =>
          stage.id === stageId ? { ...stage, done: !stage.done } : stage,
        ),
      })),
    }),
    now,
  );
}

export async function setCampaignStatus(
  storage: StorageAdapter,
  id: string,
  status: Exclude<CampaignStatus, 'completed'>,
  now: Date,
): Promise<Campaign> {
  return storage.transaction(async (tx) => {
    const current = await tx.get('campaigns', id);
    if (!current) throw new CampaignNotFoundError(id);
    if (current.status === 'completed') return current;
    const next: Campaign = { ...current, status, updatedAt: now.toISOString() };
    await tx.put('campaigns', next);
    return next;
  });
}

export interface CampaignResult {
  outcome: 'completed' | 'reopened' | 'duplicate';
  campaign: Campaign;
  xp: XpChange | null;
}

/** Completes a campaign whose stages are all passed and grants its reward — once. */
export async function completeCampaign(
  storage: StorageAdapter,
  id: string,
  now: Date,
): Promise<CampaignResult> {
  return storage.transaction(async (tx) => {
    const campaign = await tx.get('campaigns', id);
    if (!campaign) throw new CampaignNotFoundError(id);
    if (campaign.status === 'completed') return { outcome: 'duplicate', campaign, xp: null };

    const progress = campaignProgress(campaign, await tx.getAll('quests'));
    if (progress.total === 0 || progress.done < progress.total) throw new CampaignNotReadyError();

    const key = `campaign-completion:${newId()}`;
    const xp = await awardXp(tx, {
      amount: campaign.xpReward,
      sourceKind: 'campaign',
      sourceId: campaign.id,
      idempotencyKey: key,
      attribute: null,
      classId: null,
      note: campaign.title,
      now,
    });
    let currencyTransactionId: string | null = null;
    if (campaign.creditReward > 0) {
      const credits = await awardCredits(tx, {
        amount: campaign.creditReward,
        sourceKind: 'campaign',
        sourceId: campaign.id,
        idempotencyKey: key,
        note: campaign.title,
        now,
      });
      currencyTransactionId = credits.transaction.id;
    }
    const completed: Campaign = {
      ...campaign,
      status: 'completed',
      completedAt: now.toISOString(),
      xpTransactionId: xp.transaction.id,
      currencyTransactionId,
      updatedAt: now.toISOString(),
    };
    await tx.put('campaigns', completed);
    return { outcome: 'completed', campaign: completed, xp };
  });
}

/** Reopens a completed campaign and takes its reward back. */
export async function reopenCampaign(
  storage: StorageAdapter,
  id: string,
  now: Date,
): Promise<CampaignResult> {
  return storage.transaction(async (tx) => {
    const campaign = await tx.get('campaigns', id);
    if (!campaign) throw new CampaignNotFoundError(id);
    if (campaign.status !== 'completed') return { outcome: 'duplicate', campaign, xp: null };

    const xp = campaign.xpTransactionId ? await reverseXp(tx, campaign.xpTransactionId, now) : null;
    if (campaign.currencyTransactionId) {
      await reverseCredits(tx, campaign.currencyTransactionId, now);
    }
    const reopened: Campaign = {
      ...campaign,
      status: 'active',
      completedAt: null,
      xpTransactionId: null,
      currencyTransactionId: null,
      updatedAt: now.toISOString(),
    };
    await tx.put('campaigns', reopened);
    return { outcome: 'reopened', campaign: reopened, xp };
  });
}

/** Deletes a campaign and detaches its quests. Earned rewards stay. */
export async function deleteCampaign(
  storage: StorageAdapter,
  id: string,
  now: Date,
): Promise<void> {
  await storage.transaction(async (tx) => {
    await tx.delete('campaigns', id);
    for (const quest of await tx.getAll('quests')) {
      if (quest.campaignId === id) {
        await tx.put('quests', {
          ...quest,
          campaignId: null,
          stageId: null,
          updatedAt: now.toISOString(),
        });
      }
    }
  });
}
