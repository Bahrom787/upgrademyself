/**
 * Storage port. The core never talks to IndexedDB or SQLite directly — every platform
 * supplies an adapter that satisfies this interface (see packages/storage).
 */
import type { TableName, Tables } from './model';

/**
 * 1 — initial tables.
 * 2 — `skills` table; `skillIds` on quests and XP transactions.
 * 3 — `goals` and `campaigns` tables; `goalId`, `campaignId`, `stageId` on quests.
 * 4 — `habits`, `habitCompletions`, `focusSessions` tables; `recovery` in settings.
 * 5 — `calendarEvents`, `projects`, `projectItems` tables; `projectId` on quests.
 * 6 — `books`, `readingSessions`, `notes`, `journalEntries` tables; `journal` in settings.
 * 7 — `upgrades`, `upgradePurchases`, `questTemplates` tables; `cosmetics` on the character.
 * 8 — `aiProviders`, `aiConversations`, `aiMessages`, `aiMemories` tables; `ai` in settings.
 * 9 — `achievementUnlocks`, `notifications`, `challenges`, `bosses`, `shopItems`,
 *     `inventoryItems` tables; `bossId` on quests.
 * 10 — `appearance` in settings (own themes, backdrop, Dashboard layout). No new tables.
 */
export const SCHEMA_VERSION = 10;

export interface TableSpec {
  /** Non-unique secondary indexes. */
  indexes: readonly string[];
  /** Unique secondary indexes. Writing a duplicate throws UniqueConstraintError. */
  unique: readonly string[];
}

/** Index definitions shared by every adapter. */
export const TABLE_SPECS: { readonly [K in TableName]: TableSpec } = {
  characters: { indexes: [], unique: [] },
  classes: { indexes: [], unique: [] },
  quests: { indexes: ['status', 'type'], unique: [] },
  questCompletions: { indexes: ['questId', 'xpTransactionId'], unique: ['activeKey'] },
  xpTransactions: { indexes: ['createdAt'], unique: ['idempotencyKey'] },
  currencyTransactions: { indexes: ['createdAt'], unique: ['idempotencyKey'] },
  settings: { indexes: [], unique: [] },
  skills: { indexes: ['category'], unique: [] },
  goals: { indexes: ['status'], unique: [] },
  campaigns: { indexes: ['status'], unique: [] },
  habits: { indexes: ['status'], unique: [] },
  habitCompletions: { indexes: ['habitId', 'dayKey', 'xpTransactionId'], unique: ['activeKey'] },
  focusSessions: { indexes: ['startedAt'], unique: [] },
  calendarEvents: { indexes: ['date'], unique: [] },
  projects: { indexes: ['status'], unique: [] },
  projectItems: { indexes: ['projectId'], unique: [] },
  books: { indexes: ['status'], unique: [] },
  readingSessions: { indexes: ['bookId', 'dayKey'], unique: [] },
  notes: { indexes: ['folder'], unique: [] },
  journalEntries: { indexes: ['date'], unique: [] },
  upgrades: { indexes: ['kind'], unique: [] },
  upgradePurchases: { indexes: ['upgradeId'], unique: ['activeKey'] },
  questTemplates: { indexes: [], unique: [] },
  aiProviders: { indexes: [], unique: [] },
  aiConversations: { indexes: ['updatedAt'], unique: [] },
  aiMessages: { indexes: ['conversationId'], unique: [] },
  aiMemories: { indexes: [], unique: [] },
  achievementUnlocks: { indexes: [], unique: [] },
  notifications: { indexes: ['createdAt'], unique: [] },
  challenges: { indexes: [], unique: [] },
  bosses: { indexes: [], unique: [] },
  shopItems: { indexes: [], unique: [] },
  inventoryItems: { indexes: ['shopItemId'], unique: [] },
};

export const TABLE_NAMES = Object.keys(TABLE_SPECS) as TableName[];

/** Tables that existed in each schema version — needed to verify old backups. */
const ADDED_IN: Readonly<Record<number, readonly TableName[]>> = {
  2: ['skills'],
  3: ['goals', 'campaigns'],
  4: ['habits', 'habitCompletions', 'focusSessions'],
  5: ['calendarEvents', 'projects', 'projectItems'],
  6: ['books', 'readingSessions', 'notes', 'journalEntries'],
  7: ['upgrades', 'upgradePurchases', 'questTemplates'],
  8: ['aiProviders', 'aiConversations', 'aiMessages', 'aiMemories'],
  9: ['achievementUnlocks', 'notifications', 'challenges', 'bosses', 'shopItems', 'inventoryItems'],
};

function tablesOf(version: number): TableName[] {
  const later = Object.entries(ADDED_IN)
    .filter(([added]) => Number(added) > version)
    .flatMap(([, names]) => names);
  return TABLE_NAMES.filter((name) => !later.includes(name));
}

export const TABLES_BY_VERSION: Readonly<Record<number, readonly TableName[]>> = {
  1: tablesOf(1),
  2: tablesOf(2),
  3: tablesOf(3),
  4: tablesOf(4),
  5: tablesOf(5),
  6: tablesOf(6),
  7: tablesOf(7),
  8: tablesOf(8),
  9: tablesOf(9),
  10: tablesOf(10),
};

export class UniqueConstraintError extends Error {
  constructor(
    readonly table: string,
    readonly index: string,
  ) {
    super(`Unique constraint violated on ${table}.${index}`);
    this.name = 'UniqueConstraintError';
  }
}

export interface StorageTx {
  get<K extends TableName>(table: K, id: string): Promise<Tables[K] | undefined>;
  getAll<K extends TableName>(table: K): Promise<Tables[K][]>;
  /** Look up records by a declared secondary index. */
  findBy<K extends TableName>(table: K, index: string, value: string): Promise<Tables[K][]>;
  put<K extends TableName>(table: K, record: Tables[K]): Promise<void>;
  delete<K extends TableName>(table: K, id: string): Promise<void>;
}

export interface StorageAdapter extends StorageTx {
  /**
   * Runs `fn` atomically over all tables: either every write is committed or none is.
   * Inside `fn`, only await methods of the provided `tx`.
   */
  transaction<T>(fn: (tx: StorageTx) => Promise<T>): Promise<T>;
  /** Removes every record from every table. */
  clear(): Promise<void>;
  close(): void;
}
