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
  /** Cached sum of active upgrade purchases. The purchases are the source of truth. */
  skillPointsSpent: z.number().int().min(0),
  /** Unlocked cosmetics currently worn. Each holds an upgrade id or null. (schema v7) */
  cosmetics: z
    .object({
      titleId: z.string().nullable(),
      frameId: z.string().nullable(),
      accentId: z.string().nullable(),
      specializationId: z.string().nullable(),
    })
    .default({ titleId: null, frameId: null, accentId: null, specializationId: null }),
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
  /** IT project this quest belongs to. (schema v5) */
  projectId: z.string().nullable().default(null),
  /** Boss this quest deals damage to when it is completed. (schema v9) */
  bossId: z.string().nullable().default(null),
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

// ── Calendar (schema v5) ─────────────────────────────────────────────────────

export const EVENT_CATEGORIES = [
  'school',
  'commute',
  'training',
  'study',
  'project',
  'family',
  'rest',
  'other',
] as const;
export type EventCategory = (typeof EVENT_CATEGORIES)[number];

export const EVENT_REPEATS = ['none', 'daily', 'weekly'] as const;
export type EventRepeat = (typeof EVENT_REPEATS)[number];

/** Calendar day without a time zone, `YYYY-MM-DD`. */
const localDay = z.string().refine(
  (value) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const date = new Date(`${value}T00:00:00Z`);
    return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value);
  },
  { message: 'Expected a calendar date, YYYY-MM-DD' },
);
/** Wall-clock time, `HH:MM`. */
const localTime = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Expected a time, HH:MM');

const calendarEventFields = {
  title: z.string().trim().min(1).max(120),
  notes: z.string().max(2000),
  category: z.enum(EVENT_CATEGORIES),
  /** Day of the event, or of its first occurrence when it repeats. Wall-clock, no time zone. */
  date: localDay,
  allDay: z.boolean(),
  startTime: localTime.nullable(),
  endTime: localTime.nullable(),
  repeat: z.enum(EVENT_REPEATS),
  /** ISO weekdays for a weekly repeat. */
  days: z.array(z.number().int().min(1).max(7)).max(7),
  /** Last day of a repeating event, inclusive. */
  until: localDay.nullable(),
  /** A quest this block of time is reserved for. */
  questId: z.string().nullable(),
};

function eventTimesValid(event: {
  allDay: boolean;
  startTime: string | null;
  endTime: string | null;
}): boolean {
  if (event.allDay) return true;
  return event.startTime !== null && event.endTime !== null && event.endTime > event.startTime;
}
const eventTimesMessage = { message: 'A timed event needs a start and a later end' };

export const calendarEventInputSchema = z
  .object(calendarEventFields)
  .refine(eventTimesValid, eventTimesMessage);
export type CalendarEventInput = z.infer<typeof calendarEventInputSchema>;

export const calendarEventSchema = z
  .object({
    ...calendarEventFields,
    id: z.string().min(1),
    /** Single occurrences of a repeating event that were removed. */
    skipDates: z.array(localDay).max(1000),
    createdAt: isoDateTime,
    updatedAt: isoDateTime,
  })
  .refine(eventTimesValid, eventTimesMessage);
export type CalendarEvent = z.infer<typeof calendarEventSchema>;

// ── IT projects (schema v5) ──────────────────────────────────────────────────

export const PROJECT_STATUSES = ['idea', 'active', 'paused', 'released', 'archived'] as const;
export type ProjectStatus = (typeof PROJECT_STATUSES)[number];

const checkItemSchema = z.object({
  id: z.string().min(1),
  title: z.string().trim().min(1).max(160),
  done: z.boolean(),
});
export type CheckItem = z.infer<typeof checkItemSchema>;

const releaseSchema = z.object({
  id: z.string().min(1),
  version: z.string().trim().min(1).max(40),
  /** Calendar day of the release. */
  date: localDay,
  notes: z.string().max(2000),
});
export type ProjectRelease = z.infer<typeof releaseSchema>;

/** What a read-only look at the public repository returned. Untrusted, display only. */
const repoInfoSchema = z.object({
  fetchedAt: isoDateTime,
  description: z.string().max(500),
  openIssues: z.number().int().min(0),
  stars: z.number().int().min(0),
  pushedAt: isoDateTime.nullable(),
  defaultBranch: z.string().max(100),
});
export type RepoInfo = z.infer<typeof repoInfoSchema>;

export const projectInputSchema = z.object({
  name: z.string().trim().min(1).max(80),
  description: z.string().max(2000),
  status: z.enum(PROJECT_STATUSES),
  /** `https://github.com/owner/repo`, or empty. */
  repoUrl: z
    .string()
    .trim()
    .max(200)
    .refine((value) => value === '' || /^https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/?$/.test(value), {
      message: 'Expected https://github.com/owner/repo',
    }),
  /** Version currently being worked on. */
  version: z.string().trim().max(40),
  notes: z.string().max(20000),
  goalId: z.string().nullable(),
  skillIds: z.array(z.string()).max(8),
  milestones: z.array(checkItemSchema).max(100),
  releaseChecklist: z.array(checkItemSchema).max(100),
});
export type ProjectInput = z.infer<typeof projectInputSchema>;

export const projectSchema = projectInputSchema.extend({
  id: z.string().min(1),
  releases: z.array(releaseSchema).max(500),
  repoInfo: repoInfoSchema.nullable(),
  createdAt: isoDateTime,
  updatedAt: isoDateTime,
});
export type Project = z.infer<typeof projectSchema>;

export const PROJECT_ITEM_KINDS = ['feature', 'bug', 'task'] as const;
export type ProjectItemKind = (typeof PROJECT_ITEM_KINDS)[number];

export const PROJECT_COLUMNS = ['backlog', 'todo', 'doing', 'done'] as const;
export type ProjectColumn = (typeof PROJECT_COLUMNS)[number];

export const projectItemInputSchema = z.object({
  projectId: z.string().min(1),
  kind: z.enum(PROJECT_ITEM_KINDS),
  title: z.string().trim().min(1).max(160),
  description: z.string().max(4000),
  column: z.enum(PROJECT_COLUMNS),
  priority: z.enum(PRIORITIES),
  /** Version this item is planned for. */
  version: z.string().trim().max(40),
});
export type ProjectItemInput = z.infer<typeof projectItemInputSchema>;

export const projectItemSchema = projectItemInputSchema.extend({
  id: z.string().min(1),
  /** Quest created from this item. Completing the quest moves the item to "done". */
  questId: z.string().nullable(),
  createdAt: isoDateTime,
  updatedAt: isoDateTime,
});
export type ProjectItem = z.infer<typeof projectItemSchema>;

// ── Library (schema v6) ──────────────────────────────────────────────────────

export const BOOK_KINDS = ['book', 'course', 'article', 'video'] as const;
export type BookKind = (typeof BOOK_KINDS)[number];

export const BOOK_UNITS = ['pages', 'chapters', 'lessons', 'minutes'] as const;
export type BookUnit = (typeof BOOK_UNITS)[number];

export const BOOK_STATUSES = ['planned', 'reading', 'paused'] as const;
export type BookStatus = (typeof BOOK_STATUSES)[number];

/** Only plain web links are accepted, so a stored address can never run a script. */
const webUrl = z
  .string()
  .trim()
  .max(500)
  .refine((value) => value === '' || /^https?:\/\/[^\s]+$/i.test(value), {
    message: 'Expected an http(s) address',
  });

export const bookInputSchema = z.object({
  title: z.string().trim().min(1).max(160),
  author: z.string().trim().max(120),
  kind: z.enum(BOOK_KINDS),
  /** What progress is counted in. */
  unit: z.enum(BOOK_UNITS),
  total: z.number().int().min(1).max(100_000),
  url: webUrl,
  notes: z.string().max(5000),
  skillIds: z.array(z.string()).max(8),
  goalId: z.string().nullable(),
  /** XP for the whole material; it is paid out in proportion to real progress. */
  xpReward: z.number().int().min(0).max(3000),
});
export type BookInput = z.infer<typeof bookInputSchema>;

export const bookSchema = bookInputSchema.extend({
  id: z.string().min(1),
  status: z.enum(BOOK_STATUSES),
  createdAt: isoDateTime,
  updatedAt: isoDateTime,
});
export type Book = z.infer<typeof bookSchema>;

export const readingSessionSchema = z.object({
  id: z.string().min(1),
  bookId: z.string().min(1),
  /** Local calendar day, YYYY-MM-DD. */
  dayKey: z.string().min(1),
  /** Units (pages, lessons…) finished in this session. */
  units: z.number().int().min(1).max(100_000),
  minutes: z.number().int().min(0).max(1440).nullable(),
  note: z.string().max(500),
  xpTransactionId: z.string().nullable(),
  createdAt: isoDateTime,
});
export type ReadingSession = z.infer<typeof readingSessionSchema>;

// ── Knowledge base (schema v6) ───────────────────────────────────────────────

export const noteInputSchema = z.object({
  title: z.string().trim().min(1).max(160),
  /** Markdown. `[[Another note]]` links to the note with that title. */
  body: z.string().max(100_000),
  /** Folder path, segments separated by `/`. Empty for the top level. */
  folder: z.string().trim().max(120),
  tags: z.array(z.string().trim().min(1).max(24)).max(12),
  pinned: z.boolean(),
  skillIds: z.array(z.string()).max(8),
});
export type NoteInput = z.infer<typeof noteInputSchema>;

export const noteSchema = noteInputSchema.extend({
  id: z.string().min(1),
  createdAt: isoDateTime,
  updatedAt: isoDateTime,
});
export type Note = z.infer<typeof noteSchema>;

// ── Journal (schema v6) ──────────────────────────────────────────────────────

export const journalEntrySchema = z.object({
  id: z.string().min(1),
  /** Local calendar day the entry is about. */
  date: localDay,
  /**
   * When the journal is locked the text is stored encrypted: `body` holds the ciphertext
   * and `title` and `tags` are empty.
   */
  encrypted: z.boolean(),
  title: z.string().max(160),
  body: z.string().max(600_000),
  tags: z.array(z.string().trim().min(1).max(24)).max(12),
  xpTransactionId: z.string().nullable(),
  createdAt: isoDateTime,
  updatedAt: isoDateTime,
});
export type JournalEntry = z.infer<typeof journalEntrySchema>;

// ── Skill-point upgrades (schema v7) ─────────────────────────────────────────

/**
 * What skill points can unlock. Every kind is cosmetic or a convenience — none of them
 * can add XP, levels or skill progress: those come only from things actually done.
 */
export const UPGRADE_KINDS = [
  'title',
  'frame',
  'accent',
  'visual',
  'templates',
  'specialization',
  'collectible',
] as const;
export type UpgradeKind = (typeof UPGRADE_KINDS)[number];

/** Kinds a user can add to the catalogue themselves. The rest need code behind them. */
export const CUSTOM_UPGRADE_KINDS = ['title', 'specialization', 'collectible'] as const;

export const upgradeSchema = z.object({
  id: z.string().min(1),
  kind: z.enum(UPGRADE_KINDS),
  name: z.string().trim().min(1).max(60),
  description: z.string().max(300),
  /** Skill points it costs. */
  cost: z.number().int().min(1).max(50),
  /**
   * Kind-specific payload: a frame, accent, visual or emblem id; the number of template
   * slots; the attribute a specialization leans on. Empty for titles.
   */
  value: z.string().max(60),
  builtIn: z.boolean(),
  createdAt: isoDateTime,
  updatedAt: isoDateTime,
});
export type Upgrade = z.infer<typeof upgradeSchema>;

export const upgradePurchaseSchema = z.object({
  id: z.string().min(1),
  upgradeId: z.string().min(1),
  /** Name and kind at the time, kept for the history. */
  name: z.string().max(60),
  kind: z.enum(UPGRADE_KINDS),
  cost: z.number().int().min(1).max(50),
  /** `upgrade:${upgradeId}` while owned, `refunded:${id}` afterwards — unique. */
  activeKey: z.string().min(1),
  purchasedAt: isoDateTime,
  refundedAt: isoDateTime.nullable(),
});
export type UpgradePurchase = z.infer<typeof upgradePurchaseSchema>;

export const questTemplateSchema = z.object({
  id: z.string().min(1),
  name: z.string().trim().min(1).max(80),
  quest: questInputSchema,
  createdAt: isoDateTime,
});
export type QuestTemplate = z.infer<typeof questTemplateSchema>;

// ── SYSTEM AI (schema v8) ────────────────────────────────────────────────────

export const AI_PROVIDER_KINDS = [
  'lmstudio',
  'magnitude',
  'ollama',
  'openrouter',
  'custom',
] as const;
export type AiProviderKind = (typeof AI_PROVIDER_KINDS)[number];

/**
 * Where an OpenAI-compatible chat endpoint lives. The API key is NOT part of this record:
 * keys never enter the database or a backup.
 */
export const aiProviderSchema = z.object({
  id: z.string().min(1),
  kind: z.enum(AI_PROVIDER_KINDS),
  name: z.string().trim().min(1).max(60),
  /** Base address ending in `/v1`, e.g. `http://localhost:1234/v1`. */
  baseUrl: z.string().trim().min(1).max(300),
  /** Model id; empty means "pick one from what the server offers". */
  model: z.string().trim().max(200),
  temperature: z.number().min(0).max(2),
  maxTokens: z.number().int().min(64).max(32_000),
  createdAt: isoDateTime,
  updatedAt: isoDateTime,
});
export type AiProvider = z.infer<typeof aiProviderSchema>;

export const aiConversationSchema = z.object({
  id: z.string().min(1),
  title: z.string().max(120),
  createdAt: isoDateTime,
  updatedAt: isoDateTime,
});
export type AiConversation = z.infer<typeof aiConversationSchema>;

export const AI_ACTION_KINDS = [
  'quest',
  'habit',
  'goal',
  'event',
  'campaign',
  'note',
  'memory',
] as const;
export type AiActionKind = (typeof AI_ACTION_KINDS)[number];

/** A change the assistant proposed. Nothing happens until the user approves it. */
export const aiActionSchema = z.object({
  id: z.string().min(1),
  kind: z.enum(AI_ACTION_KINDS),
  /** Validated, ready-to-apply input for the matching engine. */
  payload: z.record(z.string(), z.unknown()),
  /** One-line description shown in the preview. */
  summary: z.string().max(300),
  status: z.enum(['pending', 'applied', 'dismissed']),
  /** Id of the record created when it was applied. */
  resultId: z.string().nullable(),
});
export type AiAction = z.infer<typeof aiActionSchema>;

export const aiMessageSchema = z.object({
  id: z.string().min(1),
  conversationId: z.string().min(1),
  role: z.enum(['user', 'assistant']),
  content: z.string().max(200_000),
  actions: z.array(aiActionSchema).max(30),
  /** Provider and model that produced an assistant message. */
  model: z.string().max(260),
  /** Set when generation failed or was stopped. */
  error: z.string().max(500).nullable(),
  createdAt: isoDateTime,
});
export type AiMessage = z.infer<typeof aiMessageSchema>;

/** Something the user asked the assistant to keep in mind across conversations. */
export const aiMemorySchema = z.object({
  id: z.string().min(1),
  text: z.string().trim().min(1).max(500),
  createdAt: isoDateTime,
});
export type AiMemory = z.infer<typeof aiMemorySchema>;

/** Kinds of the user's data that may be shown to the assistant. The journal is not one. */
export const AI_CONTEXT_PARTS = [
  'profile',
  'quests',
  'goals',
  'campaigns',
  'habits',
  'schedule',
  'skills',
  'projects',
  'library',
] as const;
export type AiContextPart = (typeof AI_CONTEXT_PARTS)[number];

// ── Advanced RPG (schema v9) ─────────────────────────────────────────────────

/** An achievement that has been earned. Achievements are never taken back. */
export const achievementUnlockSchema = z.object({
  /** The achievement's id from the catalogue. */
  id: z.string().min(1),
  unlockedAt: isoDateTime,
});
export type AchievementUnlock = z.infer<typeof achievementUnlockSchema>;

export const NOTIFICATION_KINDS = [
  'achievement',
  'level',
  'boss',
  'challenge',
  'shop',
  'system',
] as const;
export type NotificationKind = (typeof NOTIFICATION_KINDS)[number];

export const notificationSchema = z.object({
  id: z.string().min(1),
  kind: z.enum(NOTIFICATION_KINDS),
  title: z.string().max(120),
  body: z.string().max(300),
  /**
   * In-app path to open, e.g. `/achievements`, or empty. Never a full address: backups are
   * untrusted, so a link that could leave the app (or run a script) is rejected outright.
   */
  link: z
    .string()
    .max(120)
    .regex(/^(\/[A-Za-z0-9_\-/]*)?$/)
    .refine((value) => !value.startsWith('//')),
  createdAt: isoDateTime,
  readAt: isoDateTime.nullable(),
});
export type AppNotification = z.infer<typeof notificationSchema>;

export const CHALLENGE_METRICS = [
  'quests',
  'focusMinutes',
  'habitMarks',
  'readingUnits',
  'xp',
] as const;
export type ChallengeMetric = (typeof CHALLENGE_METRICS)[number];

export const challengeInputSchema = z.object({
  title: z.string().trim().min(1).max(120),
  metric: z.enum(CHALLENGE_METRICS),
  target: z.number().int().min(1).max(100_000),
  /** First and last local day, inclusive. */
  startDay: localDay,
  endDay: localDay,
  xpReward: z.number().int().min(0).max(500),
});
export type ChallengeInput = z.infer<typeof challengeInputSchema>;

export const challengeSchema = challengeInputSchema.extend({
  id: z.string().min(1),
  /** Set when the reward was claimed. An unfinished challenge simply ends — nothing is lost. */
  completedAt: isoDateTime.nullable(),
  xpTransactionId: z.string().nullable(),
  createdAt: isoDateTime,
});
export type Challenge = z.infer<typeof challengeSchema>;

export const bossInputSchema = z.object({
  name: z.string().trim().min(1).max(80),
  description: z.string().max(1000),
  /** Health: the XP of linked quests that has to be earned to defeat it. */
  maxHp: z.number().int().min(50).max(50_000),
  /** The day of the real event (exam, release…), or null. */
  deadline: localDay.nullable(),
  sigil: z.string().max(20),
});
export type BossInput = z.infer<typeof bossInputSchema>;

export const bossSchema = bossInputSchema.extend({
  id: z.string().min(1),
  defeatedAt: isoDateTime.nullable(),
  xpTransactionId: z.string().nullable(),
  currencyTransactionId: z.string().nullable(),
  createdAt: isoDateTime,
  updatedAt: isoDateTime,
});
export type Boss = z.infer<typeof bossSchema>;

export const shopItemInputSchema = z.object({
  name: z.string().trim().min(1).max(80),
  description: z.string().max(300),
  /** Price in System Credits. */
  price: z.number().int().min(1).max(100_000),
});
export type ShopItemInput = z.infer<typeof shopItemInputSchema>;

export const shopItemSchema = shopItemInputSchema.extend({
  id: z.string().min(1),
  archived: z.boolean(),
  createdAt: isoDateTime,
  updatedAt: isoDateTime,
});
export type ShopItem = z.infer<typeof shopItemSchema>;

/** A reward bought in the shop, waiting to be used. */
export const inventoryItemSchema = z.object({
  id: z.string().min(1),
  shopItemId: z.string().min(1),
  /** Name and price at the time of purchase. */
  name: z.string().max(80),
  price: z.number().int().min(1),
  currencyTransactionId: z.string().min(1),
  purchasedAt: isoDateTime,
  usedAt: isoDateTime.nullable(),
  refundedAt: isoDateTime.nullable(),
});
export type InventoryItem = z.infer<typeof inventoryItemSchema>;

// ── Ledgers ──────────────────────────────────────────────────────────────────

export const LEDGER_SOURCES = [
  'quest',
  'manual',
  'reversal',
  'goal',
  'campaign',
  'habit',
  'focus',
  'reading',
  'journal',
  'challenge',
  'boss',
  'achievement',
  'purchase',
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

/** `off` — a plain background; `static` — the grid; `interactive` — the grid answers the pointer. */
export const BACKDROP_MODES = ['off', 'static', 'interactive'] as const;
export type BackdropMode = (typeof BACKDROP_MODES)[number];

export const MAX_CUSTOM_THEMES = 20;

/**
 * Colours are strictly `#rrggbb`. They end up in CSS, and themes can arrive in a file from
 * someone else — anything that is not a plain colour must never get that far.
 */
const hexColor = z.string().regex(/^#[0-9a-fA-F]{6}$/);

export const CUSTOM_THEME_COLORS = [
  'bg',
  'panel',
  'line',
  'fg',
  'muted',
  'primary',
  'accent',
] as const;
export type CustomThemeColor = (typeof CUSTOM_THEME_COLORS)[number];

export const customThemeSchema = z.object({
  id: z.string().regex(/^custom-[a-z0-9-]{1,40}$/),
  name: z.string().trim().min(1).max(40),
  colors: z.object({
    bg: hexColor,
    panel: hexColor,
    line: hexColor,
    fg: hexColor,
    muted: hexColor,
    primary: hexColor,
    accent: hexColor,
  }),
  /** 0…1: strength of glows and backdrop light. */
  glow: z.number().min(0).max(1),
  /** Backdrop blur of glass panels, px. */
  blur: z.number().min(0).max(30),
  radius: z.number().min(0).max(28),
});
export type CustomTheme = z.infer<typeof customThemeSchema>;

export const SETTINGS_ID = 'app';

export const appSettingsSchema = z.object({
  id: z.literal(SETTINGS_ID),
  onboardingCompleted: z.boolean(),
  language: z.enum(LANGUAGES),
  timeZone: z.string().min(1),
  themeId: z.string().min(1),
  motion: z.enum(MOTION_MODES),
  // `sound` (removed in December 2026): the app makes no sounds. Old saved settings and backups that still
  // carry the field load fine: unknown keys are dropped when parsed.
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
  /** Journal lock. When set, entries are stored encrypted with a key from the passphrase. (v6) */
  journal: z
    .object({
      lock: z
        .object({
          /** Base64 salt and iteration count for PBKDF2. */
          salt: z.string().min(1),
          iterations: z.number().int().min(1000),
          /** A known text encrypted with the key — lets a passphrase be checked. */
          check: z.string().min(1),
        })
        .nullable(),
    })
    .default({ lock: null }),
  /** SYSTEM AI. Nothing is sent anywhere until a provider is chosen and a message is sent. (v8) */
  ai: z
    .object({
      activeProviderId: z.string().nullable(),
      /** Which kinds of data are included in the assistant's context. */
      context: z.array(z.enum(AI_CONTEXT_PARTS)),
      /** How many recent messages of a conversation are sent along. */
      historyMessages: z.number().int().min(2).max(60),
      /** The user agreed to send the chosen data to a provider outside this device. */
      remoteConsent: z.boolean(),
    })
    .default({
      activeProviderId: null,
      context: ['profile', 'quests', 'goals', 'habits', 'schedule', 'skills'],
      historyMessages: 16,
      remoteConsent: false,
    }),
  /** Look of the app: own themes, the backdrop and the Dashboard layout. (v10) */
  appearance: z
    .object({
      customThemes: z.array(customThemeSchema).max(MAX_CUSTOM_THEMES),
      backdrop: z.enum(BACKDROP_MODES),
      dashboard: z.object({
        /** Widget ids in display order. Unknown ids are ignored, missing ones appended. */
        order: z.array(z.string().max(40)).max(40),
        hidden: z.array(z.string().max(40)).max(40),
      }),
    })
    .default({ customThemes: [], backdrop: 'interactive', dashboard: { order: [], hidden: [] } }),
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
  calendarEvents: CalendarEvent;
  projects: Project;
  projectItems: ProjectItem;
  books: Book;
  readingSessions: ReadingSession;
  notes: Note;
  journalEntries: JournalEntry;
  upgrades: Upgrade;
  upgradePurchases: UpgradePurchase;
  questTemplates: QuestTemplate;
  aiProviders: AiProvider;
  aiConversations: AiConversation;
  aiMessages: AiMessage;
  aiMemories: AiMemory;
  achievementUnlocks: AchievementUnlock;
  notifications: AppNotification;
  challenges: Challenge;
  bosses: Boss;
  shopItems: ShopItem;
  inventoryItems: InventoryItem;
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
  calendarEvents: calendarEventSchema,
  projects: projectSchema,
  projectItems: projectItemSchema,
  books: bookSchema,
  readingSessions: readingSessionSchema,
  notes: noteSchema,
  journalEntries: journalEntrySchema,
  upgrades: upgradeSchema,
  upgradePurchases: upgradePurchaseSchema,
  questTemplates: questTemplateSchema,
  aiProviders: aiProviderSchema,
  aiConversations: aiConversationSchema,
  aiMessages: aiMessageSchema,
  aiMemories: aiMemorySchema,
  achievementUnlocks: achievementUnlockSchema,
  notifications: notificationSchema,
  challenges: challengeSchema,
  bosses: bossSchema,
  shopItems: shopItemSchema,
  inventoryItems: inventoryItemSchema,
};
