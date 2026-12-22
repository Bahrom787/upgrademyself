import {
  BUILT_IN_CLASSES,
  builtInClassId,
  buildSkillViews,
  deriveLedgerStats,
  getSettings,
  periodKey,
  PLAYER_ID,
  playerSnapshot,
  type AppSettings,
  type Campaign,
  type Character,
  type CharacterClass,
  type AchievementStats,
  type AchievementUnlock,
  achievementStats,
  type AiConversation,
  type AiMemory,
  type AiMessage,
  type AiProvider,
  type AppNotification,
  type Boss,
  type Challenge,
  type InventoryItem,
  type ShopItem,
  type Book,
  type BookView,
  buildBookViews,
  type CalendarEvent,
  type FocusSession,
  type Goal,
  type Habit,
  type HabitCompletion,
  type HabitView,
  type JournalEntry,
  type Note,
  type Project,
  type ProjectItem,
  type QuestTemplate,
  type ReadingSession,
  type Upgrade,
  type UpgradePurchase,
  ownedUpgradeIds,
  templateSlots,
  upgradeCatalog,
  buildHabitViews,
  isRecovering,
  type LedgerStats,
  type PlayerSnapshot,
  type Quest,
  type QuestCompletion,
  type Skill,
  type SkillView,
  type XpTransaction,
} from '@system/core';
import { useSuspenseQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import { useServices } from '@/app/services';

const BUILT_IN_ORDER = BUILT_IN_CLASSES.map(builtInClassId);

export const queryKeys = {
  settings: ['settings'],
  character: ['character'],
  classes: ['classes'],
  quests: ['quests'],
  completions: ['completions'],
  xpLedger: ['xpLedger'],
  skills: ['skills'],
  goals: ['goals'],
  campaigns: ['campaigns'],
  habits: ['habits'],
  habitCompletions: ['habitCompletions'],
  focusSessions: ['focusSessions'],
  calendarEvents: ['calendarEvents'],
  projects: ['projects'],
  projectItems: ['projectItems'],
  books: ['books'],
  readingSessions: ['readingSessions'],
  notes: ['notes'],
  journalEntries: ['journalEntries'],
  upgrades: ['upgrades'],
  upgradePurchases: ['upgradePurchases'],
  questTemplates: ['questTemplates'],
  aiProviders: ['aiProviders'],
  aiConversations: ['aiConversations'],
  aiMessages: ['aiMessages'],
  aiMemories: ['aiMemories'],
  achievementUnlocks: ['achievementUnlocks'],
  achievementStats: ['achievementStats'],
  notifications: ['notifications'],
  challenges: ['challenges'],
  bosses: ['bosses'],
  shopItems: ['shopItems'],
  inventoryItems: ['inventoryItems'],
} as const;

export function useSettings(): AppSettings {
  const { storage } = useServices();
  return useSuspenseQuery({
    queryKey: queryKeys.settings,
    queryFn: () => getSettings(storage),
  }).data;
}

export function useCharacter(): Character {
  const { storage } = useServices();
  return useSuspenseQuery({
    queryKey: queryKeys.character,
    queryFn: async () => {
      const character = await storage.get('characters', PLAYER_ID);
      if (!character) throw new Error('Profile is missing');
      return character;
    },
  }).data;
}

export function usePlayer(): PlayerSnapshot {
  const character = useCharacter();
  const settings = useSettings();
  return useMemo(() => playerSnapshot(character, settings), [character, settings]);
}

export function useClasses(): CharacterClass[] {
  const { storage } = useServices();
  return useSuspenseQuery({
    queryKey: queryKeys.classes,
    queryFn: async () => {
      // Built-in classes keep their canonical order; custom ones follow, oldest first.
      const rank = (item: CharacterClass): number => {
        const index = BUILT_IN_ORDER.indexOf(item.id);
        return index === -1 ? BUILT_IN_ORDER.length : index;
      };
      return (await storage.getAll('classes')).sort(
        (a, b) => rank(a) - rank(b) || a.createdAt.localeCompare(b.createdAt),
      );
    },
  }).data;
}

export function useQuests(): Quest[] {
  const { storage } = useServices();
  return useSuspenseQuery({
    queryKey: queryKeys.quests,
    queryFn: () => storage.getAll('quests'),
  }).data;
}

export function useCompletions(): QuestCompletion[] {
  const { storage } = useServices();
  return useSuspenseQuery({
    queryKey: queryKeys.completions,
    queryFn: () => storage.getAll('questCompletions'),
  }).data;
}

/** XP ledger, newest first. */
export function useXpLedger(): XpTransaction[] {
  const { storage } = useServices();
  return useSuspenseQuery({
    queryKey: queryKeys.xpLedger,
    queryFn: async () =>
      (await storage.getAll('xpTransactions')).sort((a, b) =>
        b.createdAt.localeCompare(a.createdAt),
      ),
  }).data;
}

export function useLedgerStats(): LedgerStats {
  const ledger = useXpLedger();
  return useMemo(() => deriveLedgerStats(ledger), [ledger]);
}

/** Completions that currently count (not undone), keyed by quest id for the active period. */
export function useActiveCompletions(now: Date): Map<string, QuestCompletion> {
  const quests = useQuests();
  const completions = useCompletions();
  const { timeZone } = useSettings();
  return useMemo(() => {
    const byKey = new Map(completions.map((item) => [item.activeKey, item]));
    const result = new Map<string, QuestCompletion>();
    for (const quest of quests) {
      const hit = byKey.get(`${quest.id}:${periodKey(quest.recurrence, now, timeZone)}`);
      if (hit) result.set(quest.id, hit);
    }
    return result;
  }, [quests, completions, timeZone, now]);
}

export function useSkills(): Skill[] {
  const { storage } = useServices();
  return useSuspenseQuery({
    queryKey: queryKeys.skills,
    queryFn: () => storage.getAll('skills'),
  }).data;
}

/** Skills with their level, XP and lock state, derived from the XP ledger. */
export function useSkillViews(): SkillView[] {
  const skills = useSkills();
  const ledger = useXpLedger();
  return useMemo(() => buildSkillViews(skills, ledger), [skills, ledger]);
}

export function useGoals(): Goal[] {
  const { storage } = useServices();
  return useSuspenseQuery({
    queryKey: queryKeys.goals,
    queryFn: async () =>
      (await storage.getAll('goals')).sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
  }).data;
}

export function useCampaigns(): Campaign[] {
  const { storage } = useServices();
  return useSuspenseQuery({
    queryKey: queryKeys.campaigns,
    queryFn: async () =>
      (await storage.getAll('campaigns')).sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
  }).data;
}

export function useHabits(): Habit[] {
  const { storage } = useServices();
  return useSuspenseQuery({
    queryKey: queryKeys.habits,
    queryFn: async () =>
      (await storage.getAll('habits')).sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
  }).data;
}

export function useHabitCompletions(): HabitCompletion[] {
  const { storage } = useServices();
  return useSuspenseQuery({
    queryKey: queryKeys.habitCompletions,
    queryFn: () => storage.getAll('habitCompletions'),
  }).data;
}

export function useHabitViews(now: Date): HabitView[] {
  const habits = useHabits();
  const completions = useHabitCompletions();
  const { timeZone } = useSettings();
  return useMemo(
    () => buildHabitViews(habits, completions, now, timeZone),
    [habits, completions, now, timeZone],
  );
}

/** Focus sessions, newest first. */
export function useFocusSessions(): FocusSession[] {
  const { storage } = useServices();
  return useSuspenseQuery({
    queryKey: queryKeys.focusSessions,
    queryFn: async () =>
      (await storage.getAll('focusSessions')).sort((a, b) => b.endedAt.localeCompare(a.endedAt)),
  }).data;
}

export function useRecovering(now: Date): boolean {
  return isRecovering(useSettings(), now);
}

export function useCalendarEvents(): CalendarEvent[] {
  const { storage } = useServices();
  return useSuspenseQuery({
    queryKey: queryKeys.calendarEvents,
    queryFn: () => storage.getAll('calendarEvents'),
  }).data;
}

export function useProjects(): Project[] {
  const { storage } = useServices();
  return useSuspenseQuery({
    queryKey: queryKeys.projects,
    queryFn: async () =>
      (await storage.getAll('projects')).sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
  }).data;
}

export function useProjectItems(): ProjectItem[] {
  const { storage } = useServices();
  return useSuspenseQuery({
    queryKey: queryKeys.projectItems,
    queryFn: async () =>
      (await storage.getAll('projectItems')).sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
  }).data;
}

export function useBooks(): Book[] {
  const { storage } = useServices();
  return useSuspenseQuery({
    queryKey: queryKeys.books,
    queryFn: async () =>
      (await storage.getAll('books')).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
  }).data;
}

export function useReadingSessions(): ReadingSession[] {
  const { storage } = useServices();
  return useSuspenseQuery({
    queryKey: queryKeys.readingSessions,
    queryFn: () => storage.getAll('readingSessions'),
  }).data;
}

export function useBookViews(): BookView[] {
  const books = useBooks();
  const sessions = useReadingSessions();
  return useMemo(() => buildBookViews(books, sessions), [books, sessions]);
}

/** Notes, pinned first, then most recently edited. */
export function useNotes(): Note[] {
  const { storage } = useServices();
  return useSuspenseQuery({
    queryKey: queryKeys.notes,
    queryFn: async () =>
      (await storage.getAll('notes')).sort(
        (a, b) => Number(b.pinned) - Number(a.pinned) || b.updatedAt.localeCompare(a.updatedAt),
      ),
  }).data;
}

/** Journal entries as stored (possibly encrypted), newest day first. */
export function useJournalEntries(): JournalEntry[] {
  const { storage } = useServices();
  return useSuspenseQuery({
    queryKey: queryKeys.journalEntries,
    queryFn: async () =>
      (await storage.getAll('journalEntries')).sort(
        (a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt),
      ),
  }).data;
}

/** The upgrade catalogue in the current language, with saved edits applied. */
export function useUpgradeCatalog(): Upgrade[] {
  const { storage } = useServices();
  const { language } = useSettings();
  const stored = useSuspenseQuery({
    queryKey: queryKeys.upgrades,
    queryFn: () => storage.getAll('upgrades'),
  }).data;
  return useMemo(() => upgradeCatalog(stored, language), [stored, language]);
}

/** Every purchase ever made, newest first; refunded ones included. */
export function useUpgradePurchases(): UpgradePurchase[] {
  const { storage } = useServices();
  return useSuspenseQuery({
    queryKey: queryKeys.upgradePurchases,
    queryFn: async () =>
      (await storage.getAll('upgradePurchases')).sort((a, b) =>
        b.purchasedAt.localeCompare(a.purchasedAt),
      ),
  }).data;
}

export function useQuestTemplates(): QuestTemplate[] {
  const { storage } = useServices();
  return useSuspenseQuery({
    queryKey: queryKeys.questTemplates,
    queryFn: async () =>
      (await storage.getAll('questTemplates')).sort((a, b) => a.name.localeCompare(b.name)),
  }).data;
}

export interface Cosmetics {
  /** Unlocked upgrade ids. */
  owned: Set<string>;
  title: Upgrade | null;
  frame: string | null;
  accent: string | null;
  specialization: Upgrade | null;
  /** Unlocked collectibles. */
  emblems: Upgrade[];
  /** Unlocked skill-tree views: `heat`, `branches`. */
  visuals: Set<string>;
  templateSlots: number;
}

/** What the player has unlocked and is wearing right now. */
export function useCosmetics(): Cosmetics {
  const catalog = useUpgradeCatalog();
  const purchases = useUpgradePurchases();
  const { cosmetics } = useCharacter();
  return useMemo(() => {
    const owned = ownedUpgradeIds(purchases);
    const worn = (id: string | null): Upgrade | null =>
      (id && owned.has(id) && catalog.find((upgrade) => upgrade.id === id)) || null;
    return {
      owned,
      title: worn(cosmetics.titleId),
      frame: worn(cosmetics.frameId)?.value ?? null,
      accent: worn(cosmetics.accentId)?.value ?? null,
      specialization: worn(cosmetics.specializationId),
      emblems: catalog.filter((upgrade) => upgrade.kind === 'collectible' && owned.has(upgrade.id)),
      visuals: new Set(
        catalog
          .filter((upgrade) => upgrade.kind === 'visual' && owned.has(upgrade.id))
          .map((upgrade) => upgrade.value),
      ),
      templateSlots: templateSlots(catalog, purchases),
    };
  }, [catalog, purchases, cosmetics]);
}

export function useAiProviders(): AiProvider[] {
  const { storage } = useServices();
  return useSuspenseQuery({
    queryKey: queryKeys.aiProviders,
    queryFn: async () =>
      (await storage.getAll('aiProviders')).sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
  }).data;
}

/** Conversations, most recently used first. */
export function useAiConversations(): AiConversation[] {
  const { storage } = useServices();
  return useSuspenseQuery({
    queryKey: queryKeys.aiConversations,
    queryFn: async () =>
      (await storage.getAll('aiConversations')).sort((a, b) =>
        b.updatedAt.localeCompare(a.updatedAt),
      ),
  }).data;
}

/** Every stored message, oldest first; filter by conversation where needed. */
export function useAiMessages(): AiMessage[] {
  const { storage } = useServices();
  return useSuspenseQuery({
    queryKey: queryKeys.aiMessages,
    queryFn: async () =>
      (await storage.getAll('aiMessages')).sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
  }).data;
}

export function useAiMemories(): AiMemory[] {
  const { storage } = useServices();
  return useSuspenseQuery({
    queryKey: queryKeys.aiMemories,
    queryFn: async () =>
      (await storage.getAll('aiMemories')).sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
  }).data;
}

export function useAchievementUnlocks(): AchievementUnlock[] {
  const { storage } = useServices();
  return useSuspenseQuery({
    queryKey: queryKeys.achievementUnlocks,
    queryFn: () => storage.getAll('achievementUnlocks'),
  }).data;
}

/** The numbers achievements are measured against, straight from the database. */
export function useAchievementStats(): AchievementStats {
  const { storage } = useServices();
  return useSuspenseQuery({
    queryKey: queryKeys.achievementStats,
    queryFn: () => storage.transaction((tx) => achievementStats(tx)),
  }).data;
}

/** Notifications, newest first. */
export function useNotifications(): AppNotification[] {
  const { storage } = useServices();
  return useSuspenseQuery({
    queryKey: queryKeys.notifications,
    queryFn: async () =>
      (await storage.getAll('notifications')).sort((a, b) =>
        b.createdAt.localeCompare(a.createdAt),
      ),
  }).data;
}

export function useChallenges(): Challenge[] {
  const { storage } = useServices();
  return useSuspenseQuery({
    queryKey: queryKeys.challenges,
    queryFn: async () =>
      (await storage.getAll('challenges')).sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
  }).data;
}

export function useBosses(): Boss[] {
  const { storage } = useServices();
  return useSuspenseQuery({
    queryKey: queryKeys.bosses,
    queryFn: async () =>
      (await storage.getAll('bosses')).sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
  }).data;
}

export function useShopItems(): ShopItem[] {
  const { storage } = useServices();
  return useSuspenseQuery({
    queryKey: queryKeys.shopItems,
    queryFn: async () => (await storage.getAll('shopItems')).sort((a, b) => a.price - b.price),
  }).data;
}

/** Everything ever bought, newest first. */
export function useInventory(): InventoryItem[] {
  const { storage } = useServices();
  return useSuspenseQuery({
    queryKey: queryKeys.inventoryItems,
    queryFn: async () =>
      (await storage.getAll('inventoryItems')).sort((a, b) =>
        b.purchasedAt.localeCompare(a.purchasedAt),
      ),
  }).data;
}
