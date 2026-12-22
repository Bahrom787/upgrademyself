/**
 * Domain model. Zod schemas are the single source of truth: TypeScript types are
 * inferred from them, and the same schemas validate imported backups.
 */
import { z } from 'zod';

const isoDateTime = z.string().refine((value) => !Number.isNaN(Date.parse(value)), {
  message: 'Invalid ISO date-time',
});

export const ATTRIBUTES = [
  'knowledge',
  'logic',
  'creativity',
  'focus',
  'organization',
  'communication',
  'technical',
  'wisdom',
] as const;
export type AttributeId = (typeof ATTRIBUTES)[number];

export const QUEST_TYPES = [
  'daily',
  'weekly',
  'monthly',
  'main',
  'side',
  'hidden',
  'project',
  'learning',
  'habit',
  'recovery',
  'challenge',
  'custom',
] as const;
export type QuestType = (typeof QUEST_TYPES)[number];

export const DIFFICULTIES = ['easy', 'normal', 'hard', 'expert', 'legendary'] as const;
export type Difficulty = (typeof DIFFICULTIES)[number];

export const QUEST_STATUSES = [
  'draft',
  'available',
  'in_progress',
  'paused',
  'completed',
  'postponed',
  'archived',
] as const;
export type QuestStatus = (typeof QUEST_STATUSES)[number];

/** Statuses a user can set directly. `completed` is only reachable through completeQuest(). */
export const EDITABLE_STATUSES = [
  'draft',
  'available',
  'in_progress',
  'paused',
  'postponed',
  'archived',
] as const;
export type EditableStatus = (typeof EDITABLE_STATUSES)[number];

export const PRIORITIES = ['low', 'medium', 'high', 'critical'] as const;
export type Priority = (typeof PRIORITIES)[number];

export const RECURRENCES = ['none', 'daily', 'weekly', 'monthly'] as const;
export type Recurrence = (typeof RECURRENCES)[number];

export const LANGUAGES = ['ru', 'en', 'uz'] as const;
export type Language = (typeof LANGUAGES)[number];

export const MOTION_MODES = ['full', 'reduced', 'off'] as const;
export type MotionMode = (typeof MOTION_MODES)[number];

// ── Character ────────────────────────────────────────────────────────────────

export const PLAYER_ID = 'player';

export const characterSchema = z.object({
  id: z.literal(PLAYER_ID),
  name: z.string().max(60),
  nickname: z.string().max(40),
  avatarId: z.string().max(40),
  title: z.string().max(60),
  primaryClassId: z.string().nullable(),
  classIds: z.array(z.string()).max(32),
  /** Cached sum of the XP ledger. The ledger is the source of truth. */
  totalXp: z.number().int().min(0),
  /** Cached sum of the currency ledger. */
  credits: z.number().int(),
  skillPointsSpent: z.number().int().min(0),
  createdAt: isoDateTime,
  updatedAt: isoDateTime,
});
export type Character = z.infer<typeof characterSchema>;

export const characterClassSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1).max(40),
  builtIn: z.boolean(),
  createdAt: isoDateTime,
});
export type CharacterClass = z.infer<typeof characterClassSchema>;

// ── Quests ───────────────────────────────────────────────────────────────────

export const subtaskSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1).max(160),
  done: z.boolean(),
});
export type Subtask = z.infer<typeof subtaskSchema>;

/** What the user edits in the quest form. */
export const questInputSchema = z.object({
  title: z.string().trim().min(1).max(120),
  description: z.string().max(2000),
  category: z.string().trim().max(40),
  type: z.enum(QUEST_TYPES),
  difficulty: z.enum(DIFFICULTIES),
  priority: z.enum(PRIORITIES),
  status: z.enum(EDITABLE_STATUSES),
  xpReward: z.number().int().min(0).max(5000),
  creditReward: z.number().int().min(0).max(1000),
  attribute: z.string().max(40).nullable(),
  classId: z.string().nullable(),
  /** Skills this quest trains. Its XP is shared equally between them. (schema v2) */
  skillIds: z.array(z.string()).max(8).default([]),
  /** Goal this quest works toward. (schema v3) */
  goalId: z.string().nullable().default(null),
  /** Campaign and stage this quest belongs to. (schema v3) */
  campaignId: z.string().nullable().default(null),
  stageId: z.string().nullable().default(null),
  subtasks: z.array(subtaskSchema).max(50),
  tags: z.array(z.string().trim().min(1).max(24)).max(12),
  notes: z.string().max(5000),
  deadline: isoDateTime.nullable(),
  estimateMinutes: z.number().int().min(1).max(1440).nullable(),
  recurrence: z.enum(RECURRENCES),
});
/** Input type: fields with defaults (e.g. skillIds) may be omitted. */
export type QuestInput = z.input<typeof questInputSchema>;

// ── Skills (schema v2) ───────────────────────────────────────────────────────

export const skillInputSchema = z.object({
  name: z.string().trim().min(1).max(60),
  description: z.string().max(500),
  /** A built-in category id (see SKILL_CATEGORIES) or any custom label. */
  category: z.string().trim().min(1).max(40),
  /** Hierarchy: the broader skill this one belongs to. */
  parentId: z.string().nullable(),
  /** Skills recommended first. A skill stays "locked" until they reach level 1 or it earns XP. */
  prerequisiteIds: z.array(z.string()).max(16),
  classId: z.string().nullable(),
  /** Position on the skill map. */
  position: z.object({ x: z.number().finite(), y: z.number().finite() }),
});
export type SkillInput = z.infer<typeof skillInputSchema>;

export const skillSchema = skillInputSchema.extend({
  id: z.string().min(1),
  createdAt: isoDateTime,
  updatedAt: isoDateTime,
});
export type Skill = z.infer<typeof skillSchema>;

export const questSchema = questInputSchema.extend({
  id: z.string().min(1),
  status: z.enum(QUEST_STATUSES),
  /** For recurring quests: the last period (day/week/month key) that was completed. */
  lastCompletedPeriod: z.string().nullable(),
  completedAt: isoDateTime.nullable(),
  createdAt: isoDateTime,
  updatedAt: isoDateTime,
});
export type Quest = z.infer<typeof questSchema>;

export const questCompletionSchema = z.object({
  id: z.string().min(1),
  questId: z.string().min(1),
  periodKey: z.string().min(1),
  /**
   * `${questId}:${periodKey}` while the completion is active, `undone:${id}` afterwards.
   * A unique index on this field is the hard guarantee against double rewards.
   */
  activeKey: z.string().min(1),
  xpTransactionId: z.string().min(1),
  currencyTransactionId: z.string().nullable(),
  statusBefore: z.enum(QUEST_STATUSES),
  completedAt: isoDateTime,
  undoneAt: isoDateTime.nullable(),
});
export type QuestCompletion = z.infer<typeof questCompletionSchema>;

// ── Goals (schema v3) ────────────────────────────────────────────────────────

export const GOAL_HORIZONS = ['daily', 'weekly', 'monthly', 'yearly', 'long_term'] as const;
export type GoalHorizon = (typeof GOAL_HORIZONS)[number];

export const GOAL_AREAS = ['learning', 'professional', 'personal', 'project'] as const;
export type GoalArea = (typeof GOAL_AREAS)[number];

export const GOAL_STATUSES = ['active', 'paused', 'achieved', 'archived'] as const;
export type GoalStatus = (typeof GOAL_STATUSES)[number];

export const milestoneSchema = z.object({
  id: z.string().min(1),
  title: z.string().trim().min(1).max(160),
  done: z.boolean(),
});
export type Milestone = z.infer<typeof milestoneSchema>;

export const goalInputSchema = z.object({
  title: z.string().trim().min(1).max(120),
  description: z.string().max(2000),
  horizon: z.enum(GOAL_HORIZONS),
  area: z.enum(GOAL_AREAS),
  priority: z.enum(PRIORITIES),
  /** SMART: how you will know the goal is reached. */
  metric: z.string().max(300),
  deadline: isoDateTime.nullable(),
  /** A larger goal this one is a step toward. */
  parentId: z.string().nullable(),
  milestones: z.array(milestoneSchema).max(50),
  xpReward: z.number().int().min(0).max(5000),
  creditReward: z.number().int().min(0).max(1000),
  /** What actually came out of it. */
  result: z.string().max(1000),
});
export type GoalInput = z.infer<typeof goalInputSchema>;

export const goalSchema = goalInputSchema.extend({
  id: z.string().min(1),
  status: z.enum(GOAL_STATUSES),
  achievedAt: isoDateTime.nullable(),
  xpTransactionId: z.string().nullable(),
  currencyTransactionId: z.string().nullable(),
  createdAt: isoDateTime,
  updatedAt: isoDateTime,
});
export type Goal = z.infer<typeof goalSchema>;

// ── Campaigns (schema v3) ────────────────────────────────────────────────────

export const CAMPAIGN_STATUSES = ['active', 'paused', 'completed', 'archived'] as const;
export type CampaignStatus = (typeof CAMPAIGN_STATUSES)[number];

export const CAMPAIGN_COVERS = ['route', 'summit', 'circuit', 'orbit', 'forge', 'scroll'] as const;

export const stageSchema = z.object({
  id: z.string().min(1),
  title: z.string().trim().min(1).max(160),
  description: z.string().max(500),
  /** Manual mark, for stages without quests. Stages with quests follow their quests. */
  done: z.boolean(),
});
export type Stage = z.infer<typeof stageSchema>;

export const chapterSchema = z.object({
  id: z.string().min(1),
  title: z.string().trim().min(1).max(120),
  stages: z.array(stageSchema).max(40),
});
export type Chapter = z.infer<typeof chapterSchema>;

/**
 * A fact the campaign depends on (an admission requirement, a deadline) together with
 * where and when it was checked. Entered by the user; never built into the app.
 */
export const requirementSchema = z.object({
  id: z.string().min(1),
  label: z.string().trim().min(1).max(160),
  value: z.string().max(500),
  source: z.string().max(500),
  checkedAt: z.string().max(40),
});
export type Requirement = z.infer<typeof requirementSchema>;

export const campaignInputSchema = z.object({
  title: z.string().trim().min(1).max(120),
  description: z.string().max(2000),
  cover: z.string().max(40),
  deadline: isoDateTime.nullable(),
  xpReward: z.number().int().min(0).max(20000),
  creditReward: z.number().int().min(0).max(5000),
  goalId: z.string().nullable(),
  chapters: z.array(chapterSchema).max(30),
  requirements: z.array(requirementSchema).max(60),
});
export type CampaignInput = z.infer<typeof campaignInputSchema>;

export const campaignSchema = campaignInputSchema.extend({
  id: z.string().min(1),
  status: z.enum(CAMPAIGN_STATUSES),
  completedAt: isoDateTime.nullable(),
  xpTransactionId: z.string().nullable(),
  currencyTransactionId: z.string().nullable(),
  createdAt: isoDateTime,
  updatedAt: isoDateTime,
});
export type Campaign = z.infer<typeof campaignSchema>;

// ── Habits (schema v4) ───────────────────────────────────────────────────────

export const HABIT_STATUSES = ['active', 'paused', 'archived'] as const;
export type HabitStatus = (typeof HABIT_STATUSES)[number];

export const habitInputSchema = z.object({
  title: z.string().trim().min(1).max(120),
  notes: z.string().max(1000),
  /** ISO weekdays (1 = Monday … 7 = Sunday) the habit is planned for. */
  days: z.array(z.number().int().min(1).max(7)).min(1).max(7),
  /** Flexible schedule: "N times a week, any days". Overrides `days` when set. */
  weeklyTarget: z.number().int().min(1).max(7).nullable(),
  /** XP for one full completion. A partial completion gives half. */
  xpReward: z.number().int().min(0).max(200),
  skillIds: z.array(z.string()).max(8),
  goalId: z.string().nullable(),
});
export type HabitInput = z.infer<typeof habitInputSchema>;

export const habitSchema = habitInputSchema.extend({
  id: z.string().min(1),
  status: z.enum(HABIT_STATUSES),
  createdAt: isoDateTime,
  updatedAt: isoDateTime,
});
export type Habit = z.infer<typeof habitSchema>;

export const habitCompletionSchema = z.object({
  id: z.string().min(1),
  habitId: z.string().min(1),
  /** Local calendar day, YYYY-MM-DD. */
  dayKey: z.string().min(1),
  /** `${habitId}:${dayKey}` while active, `undone:${id}` afterwards — unique. */
  activeKey: z.string().min(1),
  partial: z.boolean(),
  xpTransactionId: z.string().min(1),
  completedAt: isoDateTime,
  undoneAt: isoDateTime.nullable(),
});
export type HabitCompletion = z.infer<typeof habitCompletionSchema>;

// ── Focus sessions (schema v4) ───────────────────────────────────────────────

export const focusSessionSchema = z.object({
  id: z.string().min(1),
  questId: z.string().nullable(),
  /** Title of the task at the time, kept for history. */
  label: z.string().max(160),
  plannedMinutes: z.number().int().min(1).max(600),
  /** Minutes actually spent focusing (pauses excluded). */
  focusedMinutes: z.number().int().min(0).max(600),
  startedAt: isoDateTime,
  endedAt: isoDateTime,
  xpTransactionId: z.string().nullable(),
});
export type FocusSession = z.infer<typeof focusSessionSchema>;

// ── Ledgers ──────────────────────────────────────────────────────────────────

export const LEDGER_SOURCES = [
  'quest',
  'manual',
  'reversal',
  'goal',
  'campaign',
  'habit',
  'focus',
] as const;
export type LedgerSourceKind = (typeof LEDGER_SOURCES)[number];

const ledgerBase = {
  id: z.string().min(1),
  /** Positive for awards, negative for reversals. */
  amount: z.number().int(),
  sourceKind: z.enum(LEDGER_SOURCES),
  sourceId: z.string().nullable(),
  /** Unique. Awarding twice with the same key is a no-op. */
  idempotencyKey: z.string().min(1),
  reversesId: z.string().nullable(),
  reversedById: z.string().nullable(),
  note: z.string().max(200),
  createdAt: isoDateTime,
};

export const xpTransactionSchema = z.object({
  ...ledgerBase,
  /** Snapshot of the quest's tags at award time, so stats can be derived from the ledger alone. */
  attribute: z.string().nullable(),
  classId: z.string().nullable(),
  /** Skills that share this amount equally. (schema v2) */
  skillIds: z.array(z.string()).default([]),
});
export type XpTransaction = z.infer<typeof xpTransactionSchema>;

export const currencyTransactionSchema = z.object(ledgerBase);
export type CurrencyTransaction = z.infer<typeof currencyTransactionSchema>;

// ── Settings ─────────────────────────────────────────────────────────────────

export const SETTINGS_ID = 'app';

export const appSettingsSchema = z.object({
  id: z.literal(SETTINGS_ID),
  onboardingCompleted: z.boolean(),
  language: z.enum(LANGUAGES),
  timeZone: z.string().min(1),
  themeId: z.string().min(1),
  motion: z.enum(MOTION_MODES),
  sound: z.object({ enabled: z.boolean(), volume: z.number().min(0).max(1) }),
  sidebar: z.object({
    collapsed: z.boolean(),
    /** Section ids in display order. Unknown ids are ignored, missing ones appended. */
    order: z.array(z.string()),
    hidden: z.array(z.string()),
  }),
  progression: z.object({
    xpBase: z.number().min(1).max(1_000_000),
    xpExponent: z.number().min(0).max(3),
    skillPointsPerLevel: z.number().int().min(0).max(100),
  }),
  /** Recovery mode: a planned rest. Nothing is ever lost or penalised while it is on. (v4) */
  recovery: z
    .object({
      active: z.boolean(),
      startedAt: isoDateTime.nullable(),
      /** Planned return; recovery ends by itself once this moment has passed. */
      until: isoDateTime.nullable(),
      note: z.string().max(1000),
    })
    .default({ active: false, startedAt: null, until: null, note: '' }),
  updatedAt: isoDateTime,
});
export type AppSettings = z.infer<typeof appSettingsSchema>;

// ── Tables ───────────────────────────────────────────────────────────────────

export interface Tables {
  characters: Character;
  classes: CharacterClass;
  quests: Quest;
  questCompletions: QuestCompletion;
  xpTransactions: XpTransaction;
  currencyTransactions: CurrencyTransaction;
  settings: AppSettings;
  skills: Skill;
  goals: Goal;
  campaigns: Campaign;
  habits: Habit;
  habitCompletions: HabitCompletion;
  focusSessions: FocusSession;
}
export type TableName = keyof Tables;

export const tableSchemas: { [K in TableName]: z.ZodType<Tables[K], unknown> } = {
  characters: characterSchema,
  classes: characterClassSchema,
  quests: questSchema,
  questCompletions: questCompletionSchema,
  xpTransactions: xpTransactionSchema,
  currencyTransactions: currencyTransactionSchema,
  settings: appSettingsSchema,
  skills: skillSchema,
  goals: goalSchema,
  campaigns: campaignSchema,
  habits: habitSchema,
  habitCompletions: habitCompletionSchema,
  focusSessions: focusSessionSchema,
};
