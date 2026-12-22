/**
 * Changes proposed by the assistant. The model's answer is untrusted text: every proposal
 * is rebuilt field by field into a valid input for the matching engine, rewards are set
 * by the app (never by the model), and nothing is created until the user approves it.
 */
import {
  aiActionSchema,
  calendarEventInputSchema,
  campaignInputSchema,
  DIFFICULTIES,
  EVENT_CATEGORIES,
  EVENT_REPEATS,
  GOAL_AREAS,
  GOAL_HORIZONS,
  goalInputSchema,
  habitInputSchema,
  noteInputSchema,
  questInputSchema,
  RECURRENCES,
  type AiAction,
  type AiActionKind,
  type CalendarEventInput,
  type CampaignInput,
  type GoalInput,
  type HabitInput,
  type NoteInput,
  type QuestInput,
  type Skill,
} from '../model';
import { createEvent } from '../calendar/service';
import { createCampaign } from '../campaigns/service';
import { createGoal } from '../goals/service';
import { createHabit } from '../habits/service';
import { createNote } from '../knowledge/service';
import type { StorageAdapter } from '../ports';
import { suggestCredits, suggestXp } from '../quests/rewards';
import { createQuest } from '../quests/service';
import { newId } from '../time';
import { addMemory } from './chat';

export const AI_MAX_ACTIONS = 20;

const GOAL_XP: Record<GoalInput['horizon'], number> = {
  daily: 25,
  weekly: 100,
  monthly: 300,
  yearly: 1000,
  long_term: 2000,
};

type Raw = Record<string, unknown>;

const text = (value: unknown, max: number): string =>
  typeof value === 'string' ? value.trim().slice(0, max) : '';
const oneOf = <T extends string>(value: unknown, allowed: readonly T[], fallback: T): T =>
  typeof value === 'string' && (allowed as readonly string[]).includes(value)
    ? (value as T)
    : fallback;
const list = (value: unknown, max: number): unknown[] =>
  Array.isArray(value) ? value.slice(0, max) : [];
const day = (value: unknown): string | null =>
  typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : null;
const weekdays = (value: unknown): number[] => [
  ...new Set(
    list(value, 7).filter(
      (item): item is number =>
        Number.isInteger(item) && (item as number) >= 1 && (item as number) <= 7,
    ),
  ),
];

function questFrom(raw: Raw, skills: readonly Skill[]): QuestInput | null {
  const difficulty = oneOf(raw.difficulty, DIFFICULTIES, 'normal');
  const minutes = Number(raw.estimateMinutes);
  const estimateMinutes = Number.isFinite(minutes)
    ? Math.max(1, Math.min(1440, Math.round(minutes)))
    : null;
  // The reward follows difficulty and time, exactly as in the quest form.
  const xpReward = suggestXp(difficulty, estimateMinutes);
  const deadline = day(raw.deadline);
  const wanted = list(raw.skills, 8)
    .filter((item): item is string => typeof item === 'string')
    .map((name) => name.trim().toLocaleLowerCase());
  const recurrence = oneOf(raw.recurrence, RECURRENCES, 'none');
  const parsed = questInputSchema.safeParse({
    title: text(raw.title, 120),
    description: text(raw.description, 2000),
    category: '',
    type: recurrence === 'none' ? 'side' : recurrence,
    difficulty,
    priority: 'medium',
    status: 'available',
    xpReward,
    creditReward: suggestCredits(xpReward),
    attribute: null,
    classId: null,
    skillIds: skills
      .filter((skill) => wanted.includes(skill.name.toLocaleLowerCase()))
      .map((skill) => skill.id),
    goalId: null,
    campaignId: null,
    stageId: null,
    projectId: null,
    subtasks: list(raw.subtasks, 20)
      .map((item) => text(item, 160))
      .filter(Boolean)
      .map((title) => ({ id: newId(), title, done: false })),
    tags: [],
    notes: '',
    // Noon UTC keeps the calendar day the same in every time zone the app is used in.
    deadline: deadline ? `${deadline}T12:00:00.000Z` : null,
    estimateMinutes,
    recurrence,
  });
  return parsed.success ? parsed.data : null;
}

function habitFrom(raw: Raw): HabitInput | null {
  const days = weekdays(raw.days);
  const target = Number(raw.weeklyTarget);
  const parsed = habitInputSchema.safeParse({
    title: text(raw.title, 120),
    notes: '',
    days: days.length > 0 ? days : [1, 2, 3, 4, 5, 6, 7],
    weeklyTarget: Number.isInteger(target) && target >= 1 && target <= 7 ? target : null,
    xpReward: 15,
    skillIds: [],
    goalId: null,
  });
  return parsed.success ? parsed.data : null;
}

function goalFrom(raw: Raw): GoalInput | null {
  const horizon = oneOf(raw.horizon, GOAL_HORIZONS, 'monthly');
  const parsed = goalInputSchema.safeParse({
    title: text(raw.title, 120),
    description: text(raw.description, 2000),
    horizon,
    area: oneOf(raw.area, GOAL_AREAS, 'learning'),
    priority: 'medium',
    metric: text(raw.metric, 300),
    deadline: null,
    parentId: null,
    milestones: list(raw.milestones, 20)
      .map((item) => text(item, 160))
      .filter(Boolean)
      .map((title) => ({ id: newId(), title, done: false })),
    xpReward: GOAL_XP[horizon],
    creditReward: 0,
    result: '',
  });
  return parsed.success ? parsed.data : null;
}

function eventFrom(raw: Raw): CalendarEventInput | null {
  const date = day(raw.date);
  if (!date) return null;
  const time = (value: unknown): string | null =>
    typeof value === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(value) ? value : null;
  const startTime = time(raw.startTime);
  const endTime = time(raw.endTime);
  const parsed = calendarEventInputSchema.safeParse({
    title: text(raw.title, 120),
    notes: text(raw.notes, 2000),
    category: oneOf(raw.category, EVENT_CATEGORIES, 'other'),
    date,
    allDay: startTime === null || endTime === null,
    startTime: startTime && endTime ? startTime : null,
    endTime: startTime && endTime ? endTime : null,
    repeat: oneOf(raw.repeat, EVENT_REPEATS, 'none'),
    days: weekdays(raw.days),
    until: day(raw.until),
    questId: null,
  });
  return parsed.success ? parsed.data : null;
}

function campaignFrom(raw: Raw): CampaignInput | null {
  const chapters = list(raw.chapters, 10)
    .filter((item): item is Raw => item !== null && typeof item === 'object')
    .map((chapter) => ({
      id: newId(),
      title: text(chapter.title, 120),
      stages: list(chapter.stages, 12)
        .filter((item): item is Raw => item !== null && typeof item === 'object')
        .map((stage) => ({
          id: newId(),
          title: text(stage.title, 120),
          description: text(stage.description, 500),
          done: false,
        }))
        .filter((stage) => stage.title),
    }))
    .filter((chapter) => chapter.title);
  const stages = chapters.reduce((sum, chapter) => sum + chapter.stages.length, 0);
  if (stages === 0) return null;
  const xpReward = Math.min(5000, stages * 150);
  const parsed = campaignInputSchema.safeParse({
    title: text(raw.title, 120),
    description: text(raw.description, 2000),
    cover: 'route',
    deadline: null,
    xpReward,
    creditReward: suggestCredits(xpReward),
    goalId: null,
    chapters,
    requirements: [],
  });
  return parsed.success ? parsed.data : null;
}

function noteFrom(raw: Raw): NoteInput | null {
  const parsed = noteInputSchema.safeParse({
    title: text(raw.title, 160),
    body: typeof raw.body === 'string' ? raw.body.slice(0, 20_000) : '',
    folder: text(raw.folder, 120) || 'SYSTEM AI',
    tags: ['ai'],
    pinned: false,
    skillIds: [],
  });
  return parsed.success ? parsed.data : null;
}

/** The JSON inside the last ```system-actions block of an answer, if any. */
function actionsJson(answer: string): unknown {
  const blocks = [...answer.matchAll(/```system-actions\s*([\s\S]*?)```/gi)];
  const body = blocks[blocks.length - 1]?.[1];
  if (!body) return null;
  try {
    return JSON.parse(body) as unknown;
  } catch {
    return null;
  }
}

/**
 * Reads the proposals out of an assistant answer. Unknown kinds, broken entries and
 * anything past the limit are dropped; what remains is safe to show and to apply.
 */
export function parseAiActions(answer: string, skills: readonly Skill[]): AiAction[] {
  const json = actionsJson(answer);
  const items = Array.isArray(json)
    ? json
    : json !== null && typeof json === 'object'
      ? (json as { actions?: unknown }).actions
      : null;
  if (!Array.isArray(items)) return [];

  const actions: AiAction[] = [];
  for (const item of items.slice(0, AI_MAX_ACTIONS * 2)) {
    if (actions.length >= AI_MAX_ACTIONS) break;
    if (item === null || typeof item !== 'object') continue;
    const raw = item as Raw;
    let kind: AiActionKind;
    let payload: object | null;
    let summary: string;
    switch (raw.type) {
      case 'quest': {
        const quest = questFrom(raw, skills);
        [kind, payload, summary] = [
          'quest',
          quest,
          quest ? `${quest.title} · ${quest.difficulty} · ${quest.xpReward} XP` : '',
        ];
        break;
      }
      case 'habit': {
        const habit = habitFrom(raw);
        [kind, payload, summary] = ['habit', habit, habit?.title ?? ''];
        break;
      }
      case 'goal': {
        const goal = goalFrom(raw);
        [kind, payload, summary] = [
          'goal',
          goal,
          goal ? `${goal.title}${goal.metric ? ` — ${goal.metric}` : ''}` : '',
        ];
        break;
      }
      case 'event': {
        const event = eventFrom(raw);
        [kind, payload, summary] = [
          'event',
          event,
          event
            ? `${event.title} · ${event.date}${event.startTime ? ` ${event.startTime}–${event.endTime}` : ''}`
            : '',
        ];
        break;
      }
      case 'campaign': {
        const campaign = campaignFrom(raw);
        const stages =
          campaign?.chapters.reduce((sum, chapter) => sum + chapter.stages.length, 0) ?? 0;
        [kind, payload, summary] = [
          'campaign',
          campaign,
          campaign ? `${campaign.title} · ${campaign.chapters.length}/${stages}` : '',
        ];
        break;
      }
      case 'note': {
        const note = noteFrom(raw);
        [kind, payload, summary] = ['note', note, note?.title ?? ''];
        break;
      }
      case 'memory': {
        const memory = text(raw.text, 500);
        [kind, payload, summary] = ['memory', memory ? { text: memory } : null, memory];
        break;
      }
      default:
        continue;
    }
    if (!payload) continue;
    actions.push(
      aiActionSchema.parse({
        id: newId(),
        kind,
        payload,
        summary: summary.slice(0, 300),
        status: 'pending',
        resultId: null,
      }),
    );
  }
  return actions;
}

export class AiActionStateError extends Error {
  constructor() {
    super('This suggestion was already handled');
    this.name = 'AiActionStateError';
  }
}

async function setStatus(
  storage: StorageAdapter,
  messageId: string,
  actionId: string,
  from: AiAction['status'],
  to: AiAction['status'],
  resultId: string | null = null,
): Promise<AiAction> {
  return storage.transaction(async (tx) => {
    const message = await tx.get('aiMessages', messageId);
    const action = message?.actions.find((item) => item.id === actionId);
    if (!message || !action || action.status !== from) throw new AiActionStateError();
    const next: AiAction = { ...action, status: to, resultId };
    await tx.put('aiMessages', {
      ...message,
      actions: message.actions.map((item) => (item.id === actionId ? next : item)),
    });
    return next;
  });
}

/**
 * Carries out one approved suggestion. The payload is validated again right before use,
 * and a suggestion can be applied only once.
 */
export async function applyAiAction(
  storage: StorageAdapter,
  messageId: string,
  actionId: string,
  now: Date,
): Promise<AiAction> {
  // Claim it first, so a double click cannot create the same thing twice.
  const action = await setStatus(storage, messageId, actionId, 'pending', 'applied');
  try {
    let resultId: string;
    switch (action.kind) {
      case 'quest':
        resultId = (await createQuest(storage, questInputSchema.parse(action.payload), now)).id;
        break;
      case 'habit':
        resultId = (await createHabit(storage, habitInputSchema.parse(action.payload), now)).id;
        break;
      case 'goal':
        resultId = (await createGoal(storage, goalInputSchema.parse(action.payload), now)).id;
        break;
      case 'event':
        resultId = (await createEvent(storage, calendarEventInputSchema.parse(action.payload), now))
          .id;
        break;
      case 'campaign':
        resultId = (await createCampaign(storage, campaignInputSchema.parse(action.payload), now))
          .id;
        break;
      case 'note':
        resultId = (await createNote(storage, noteInputSchema.parse(action.payload), now)).id;
        break;
      case 'memory':
        resultId = (await addMemory(storage, String(action.payload.text ?? ''), now)).id;
        break;
    }
    return await setStatus(storage, messageId, actionId, 'applied', 'applied', resultId);
  } catch (error) {
    await setStatus(storage, messageId, actionId, 'applied', 'pending');
    throw error;
  }
}

export async function dismissAiAction(
  storage: StorageAdapter,
  messageId: string,
  actionId: string,
): Promise<AiAction> {
  return setStatus(storage, messageId, actionId, 'pending', 'dismissed');
}
