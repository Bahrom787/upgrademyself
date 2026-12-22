/**
 * Quest Engine: create / edit / delete quests, complete them for rewards, undo completions.
 *
 * Rewards are granted exactly once per quest period:
 *  - one-off quests have a single period (`once`);
 *  - recurring quests have one period per day / ISO week / month in the user's time zone.
 * There are no penalties: a missed period simply isn't rewarded.
 */
import {
  questInputSchema,
  questSchema,
  type Quest,
  type QuestCompletion,
  type QuestInput,
  type EditableStatus,
} from '../model';
import type { StorageAdapter } from '../ports';
import {
  awardCredits,
  awardXp,
  reverseCredits,
  reverseXp,
  type XpChange,
} from '../progression/ledger';
import { getSettings } from '../settings';
import { deriveSkillXp, skillProgress } from '../skills/progress';
import { newId, periodKey } from '../time';

export class QuestNotFoundError extends Error {
  constructor(id: string) {
    super(`Quest ${id} not found`);
    this.name = 'QuestNotFoundError';
  }
}

export async function createQuest(
  storage: StorageAdapter,
  input: QuestInput,
  now: Date,
): Promise<Quest> {
  const clean = questInputSchema.parse(input);
  const iso = now.toISOString();
  const quest: Quest = questSchema.parse({
    ...clean,
    id: newId(),
    lastCompletedPeriod: null,
    completedAt: null,
    createdAt: iso,
    updatedAt: iso,
  });
  await storage.put('quests', quest);
  return quest;
}

/**
 * Edits a quest. A completed quest keeps its `completed` status — use undoCompletion()
 * to reopen it, so rewards and status can never drift apart.
 */
export async function updateQuest(
  storage: StorageAdapter,
  id: string,
  input: QuestInput,
  now: Date,
): Promise<Quest> {
  const clean = questInputSchema.parse(input);
  return storage.transaction(async (tx) => {
    const current = await tx.get('quests', id);
    if (!current) throw new QuestNotFoundError(id);
    const next: Quest = questSchema.parse({
      ...current,
      ...clean,
      status: current.status === 'completed' ? 'completed' : clean.status,
      updatedAt: now.toISOString(),
    });
    await tx.put('quests', next);
    return next;
  });
}

export async function setQuestStatus(
  storage: StorageAdapter,
  id: string,
  status: EditableStatus,
  now: Date,
): Promise<Quest> {
  return storage.transaction(async (tx) => {
    const current = await tx.get('quests', id);
    if (!current) throw new QuestNotFoundError(id);
    if (current.status === 'completed') return current;
    const next: Quest = { ...current, status, updatedAt: now.toISOString() };
    await tx.put('quests', next);
    return next;
  });
}

export async function toggleSubtask(
  storage: StorageAdapter,
  questId: string,
  subtaskId: string,
  now: Date,
): Promise<Quest> {
  return storage.transaction(async (tx) => {
    const current = await tx.get('quests', questId);
    if (!current) throw new QuestNotFoundError(questId);
    const next: Quest = {
      ...current,
      subtasks: current.subtasks.map((subtask) =>
        subtask.id === subtaskId ? { ...subtask, done: !subtask.done } : subtask,
      ),
      updatedAt: now.toISOString(),
    };
    await tx.put('quests', next);
    return next;
  });
}

/** Deletes a quest and its completion records. Earned XP and credits stay in the ledgers. */
export async function deleteQuest(storage: StorageAdapter, id: string): Promise<void> {
  await storage.transaction(async (tx) => {
    for (const completion of await tx.findBy('questCompletions', 'questId', id)) {
      await tx.delete('questCompletions', completion.id);
    }
    // Time blocks and board items that pointed at the quest stay, without the link.
    for (const event of await tx.getAll('calendarEvents')) {
      if (event.questId === id) await tx.put('calendarEvents', { ...event, questId: null });
    }
    for (const item of await tx.getAll('projectItems')) {
      if (item.questId === id) await tx.put('projectItems', { ...item, questId: null });
    }
    await tx.delete('quests', id);
  });
}

/** 0…1 share of finished subtasks, or null when the quest has none. */
export function subtaskProgress(quest: Pick<Quest, 'subtasks'>): number | null {
  if (quest.subtasks.length === 0) return null;
  return quest.subtasks.filter((subtask) => subtask.done).length / quest.subtasks.length;
}

/** True when the quest needs nothing more right now (completed, or done for this period). */
export function isDoneNow(quest: Quest, now: Date, timeZone: string): boolean {
  if (quest.recurrence === 'none') return quest.status === 'completed';
  return quest.lastCompletedPeriod === periodKey(quest.recurrence, now, timeZone);
}

export interface SkillChange {
  skillId: string;
  name: string;
  xpGained: number;
  levelBefore: number;
  levelAfter: number;
}

export interface CompletionResult {
  /** `duplicate`: the quest was already completed for this period — nothing was granted. */
  outcome: 'completed' | 'duplicate';
  quest: Quest;
  completion: QuestCompletion;
  xp: XpChange | null;
  credits: number;
  /** What each linked skill gained. Empty for duplicates and quests without skills. */
  skills: SkillChange[];
}

export async function completeQuest(
  storage: StorageAdapter,
  questId: string,
  now: Date,
): Promise<CompletionResult> {
  return storage.transaction(async (tx) => {
    const quest = await tx.get('quests', questId);
    if (!quest) throw new QuestNotFoundError(questId);

    const { timeZone } = await getSettings(tx, now);
    const period = periodKey(quest.recurrence, now, timeZone);
    const activeKey = `${quest.id}:${period}`;

    const [existing] = await tx.findBy('questCompletions', 'activeKey', activeKey);
    if (existing) {
      return {
        outcome: 'duplicate',
        quest,
        completion: existing,
        xp: null,
        credits: 0,
        skills: [],
      };
    }

    const completionId = newId();
    const iso = now.toISOString();

    // Only skills that still exist receive XP.
    const linkedSkills = (
      await Promise.all((quest.skillIds ?? []).map((id) => tx.get('skills', id)))
    ).filter((skill) => skill !== undefined);
    const skillXpBefore =
      linkedSkills.length > 0 ? deriveSkillXp(await tx.getAll('xpTransactions')) : {};

    const xp = await awardXp(tx, {
      amount: quest.xpReward,
      sourceKind: 'quest',
      sourceId: quest.id,
      idempotencyKey: `quest-completion:${completionId}`,
      attribute: quest.attribute,
      classId: quest.classId,
      skillIds: linkedSkills.map((skill) => skill.id),
      note: quest.title,
      now,
    });

    const share = linkedSkills.length > 0 ? quest.xpReward / linkedSkills.length : 0;
    const skills: SkillChange[] = linkedSkills.map((skill) => {
      const before = skillXpBefore[skill.id] ?? 0;
      return {
        skillId: skill.id,
        name: skill.name,
        xpGained: share,
        levelBefore: skillProgress(before).level,
        levelAfter: skillProgress(before + share).level,
      };
    });

    let currencyTransactionId: string | null = null;
    if (quest.creditReward > 0) {
      const credits = await awardCredits(tx, {
        amount: quest.creditReward,
        sourceKind: 'quest',
        sourceId: quest.id,
        idempotencyKey: `quest-completion:${completionId}`,
        note: quest.title,
        now,
      });
      currencyTransactionId = credits.transaction.id;
    }

    const completion: QuestCompletion = {
      id: completionId,
      questId: quest.id,
      periodKey: period,
      activeKey,
      xpTransactionId: xp.transaction.id,
      currencyTransactionId,
      statusBefore: quest.status,
      completedAt: iso,
      undoneAt: null,
    };
    await tx.put('questCompletions', completion);

    const recurring = quest.recurrence !== 'none';
    const updated: Quest = {
      ...quest,
      status: recurring ? quest.status : 'completed',
      completedAt: iso,
      lastCompletedPeriod: recurring ? period : null,
      updatedAt: iso,
    };
    await tx.put('quests', updated);

    return {
      outcome: 'completed',
      quest: updated,
      completion,
      xp,
      credits: quest.creditReward,
      skills,
    };
  });
}

export interface UndoResult {
  /** `duplicate`: the completion was already undone. */
  outcome: 'undone' | 'duplicate';
  quest: Quest | null;
  xp: XpChange | null;
}

/** Cancels a completion: reverses its XP and credits and reopens the quest. */
export async function undoCompletion(
  storage: StorageAdapter,
  completionId: string,
  now: Date,
): Promise<UndoResult> {
  return storage.transaction(async (tx) => {
    const completion = await tx.get('questCompletions', completionId);
    if (!completion) throw new Error(`Completion ${completionId} not found`);
    const quest = (await tx.get('quests', completion.questId)) ?? null;
    if (completion.undoneAt) return { outcome: 'duplicate', quest, xp: null };

    const iso = now.toISOString();
    const xp = await reverseXp(tx, completion.xpTransactionId, now);
    if (completion.currencyTransactionId) {
      await reverseCredits(tx, completion.currencyTransactionId, now);
    }
    await tx.put('questCompletions', {
      ...completion,
      activeKey: `undone:${completion.id}`,
      undoneAt: iso,
    });

    if (!quest) return { outcome: 'undone', quest: null, xp };

    const remaining = (await tx.findBy('questCompletions', 'questId', quest.id))
      .filter((item) => item.id !== completion.id && !item.undoneAt)
      .sort((a, b) => a.completedAt.localeCompare(b.completedAt));
    const latest = remaining.at(-1);
    const recurring = quest.recurrence !== 'none';

    const reopened: Quest = {
      ...quest,
      status: recurring
        ? quest.status
        : completion.statusBefore === 'completed'
          ? 'available'
          : completion.statusBefore,
      completedAt: latest?.completedAt ?? null,
      lastCompletedPeriod: recurring ? (latest?.periodKey ?? null) : null,
      updatedAt: iso,
    };
    await tx.put('quests', reopened);
    return { outcome: 'undone', quest: reopened, xp };
  });
}

/** The active (not undone) completion a quest currently counts as done by, if any. */
export async function activeCompletion(
  storage: StorageAdapter,
  quest: Quest,
  now: Date,
): Promise<QuestCompletion | undefined> {
  const { timeZone } = await getSettings(storage, now);
  const key = `${quest.id}:${periodKey(quest.recurrence, now, timeZone)}`;
  const [completion] = await storage.findBy('questCompletions', 'activeKey', key);
  return completion;
}
