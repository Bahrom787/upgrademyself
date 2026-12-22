/**
 * IndexedDB adapter (Web / PWA), built on Dexie.
 *
 * Schema versions live in MIGRATIONS. To change the schema, append a new entry — never
 * edit a released one. Dexie upgrades existing databases step by step on open.
 */
import {
  TABLE_SPECS,
  UniqueConstraintError,
  type StorageAdapter,
  type StorageTx,
  type TableName,
  type Tables,
} from '@system/core';
import Dexie, { type Transaction } from 'dexie';

export const DEFAULT_DATABASE_NAME = 'system-personal-evolution';

interface Migration {
  version: number;
  /** Dexie store definitions for this version. */
  stores: Record<string, string>;
  /** Optional data upgrade, run inside the version-change transaction. */
  upgrade?: (tx: Transaction) => Promise<void> | void;
}

function storeDefinition(name: TableName): string {
  const spec = TABLE_SPECS[name];
  return ['id', ...spec.indexes, ...spec.unique.map((index) => `&${index}`)].join(', ');
}

/**
 * Released schema versions. Each entry lists only the stores it adds or changes;
 * Dexie carries the others over.
 */
const MIGRATIONS: readonly Migration[] = [
  {
    version: 1,
    stores: Object.fromEntries(
      (
        [
          'characters',
          'classes',
          'quests',
          'questCompletions',
          'xpTransactions',
          'currencyTransactions',
          'settings',
        ] as const
      ).map((name) => [name, storeDefinition(name)]),
    ),
  },
  {
    // Skills: a new table, and skill links on quests and XP transactions.
    version: 2,
    stores: { skills: storeDefinition('skills') },
    upgrade: async (tx) => {
      const addSkillIds = (record: { skillIds?: unknown }): void => {
        if (!Array.isArray(record.skillIds)) record.skillIds = [];
      };
      await tx.table('quests').toCollection().modify(addSkillIds);
      await tx.table('xpTransactions').toCollection().modify(addSkillIds);
    },
  },
  {
    // Goals and campaigns: two new tables, and links to them on quests.
    version: 3,
    stores: { goals: storeDefinition('goals'), campaigns: storeDefinition('campaigns') },
    upgrade: async (tx) => {
      await tx
        .table('quests')
        .toCollection()
        .modify((quest: { goalId?: unknown; campaignId?: unknown; stageId?: unknown }) => {
          quest.goalId ??= null;
          quest.campaignId ??= null;
          quest.stageId ??= null;
        });
    },
  },
  {
    // Habits, focus sessions, recovery mode.
    version: 4,
    stores: {
      habits: storeDefinition('habits'),
      habitCompletions: storeDefinition('habitCompletions'),
      focusSessions: storeDefinition('focusSessions'),
    },
    upgrade: async (tx) => {
      await tx
        .table('settings')
        .toCollection()
        .modify((settings: { recovery?: unknown }) => {
          settings.recovery ??= { active: false, startedAt: null, until: null, note: '' };
        });
    },
  },
  {
    // Calendar and IT projects; quests can belong to a project.
    version: 5,
    stores: {
      calendarEvents: storeDefinition('calendarEvents'),
      projects: storeDefinition('projects'),
      projectItems: storeDefinition('projectItems'),
    },
    upgrade: async (tx) => {
      await tx
        .table('quests')
        .toCollection()
        .modify((quest: { projectId?: unknown }) => {
          quest.projectId ??= null;
        });
    },
  },
  {
    // Library, knowledge base, journal.
    version: 6,
    stores: {
      books: storeDefinition('books'),
      readingSessions: storeDefinition('readingSessions'),
      notes: storeDefinition('notes'),
      journalEntries: storeDefinition('journalEntries'),
    },
    upgrade: async (tx) => {
      await tx
        .table('settings')
        .toCollection()
        .modify((settings: { journal?: unknown }) => {
          settings.journal ??= { lock: null };
        });
    },
  },
  {
    // Skill-point upgrades and quest templates.
    version: 7,
    stores: {
      upgrades: storeDefinition('upgrades'),
      upgradePurchases: storeDefinition('upgradePurchases'),
      questTemplates: storeDefinition('questTemplates'),
    },
    upgrade: async (tx) => {
      await tx
        .table('characters')
        .toCollection()
        .modify((character: { cosmetics?: unknown }) => {
          character.cosmetics ??= {
            titleId: null,
            frameId: null,
            accentId: null,
            specializationId: null,
          };
        });
    },
  },
  {
    // SYSTEM AI: providers, conversations, memory.
    version: 8,
    stores: {
      aiProviders: storeDefinition('aiProviders'),
      aiConversations: storeDefinition('aiConversations'),
      aiMessages: storeDefinition('aiMessages'),
      aiMemories: storeDefinition('aiMemories'),
    },
    upgrade: async (tx) => {
      await tx
        .table('settings')
        .toCollection()
        .modify((settings: { ai?: unknown }) => {
          settings.ai ??= {
            activeProviderId: null,
            context: ['profile', 'quests', 'goals', 'habits', 'schedule', 'skills'],
            historyMessages: 16,
            remoteConsent: false,
          };
        });
    },
  },
  {
    // Achievements, notifications, challenges, bosses, reward shop.
    version: 9,
    stores: {
      achievementUnlocks: storeDefinition('achievementUnlocks'),
      notifications: storeDefinition('notifications'),
      challenges: storeDefinition('challenges'),
      bosses: storeDefinition('bosses'),
      shopItems: storeDefinition('shopItems'),
      inventoryItems: storeDefinition('inventoryItems'),
    },
    upgrade: async (tx) => {
      await tx
        .table('quests')
        .toCollection()
        .modify((quest: { bossId?: unknown }) => {
          quest.bossId ??= null;
        });
    },
  },
  {
    // `appearance` in settings. Stored settings get the defaults when read, so there is
    // nothing to rewrite — the entry exists to keep database and schema versions in step.
    version: 10,
    stores: {},
  },
];

function isConstraintError(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  if (error.name === 'ConstraintError') return true;
  // Dexie wraps bulk failures; the cause is listed in `failures`.
  const failures = (error as { failures?: unknown }).failures;
  return Array.isArray(failures) && failures.some(isConstraintError);
}

function uniqueIndexOf(table: TableName, error: unknown): string | null {
  if (!isConstraintError(error)) return null;
  const unique = TABLE_SPECS[table].unique;
  const message = error instanceof Error ? error.message : '';
  return unique.find((index) => message.includes(index)) ?? unique[0] ?? null;
}

function field(record: object, key: string): unknown {
  return (record as Record<string, unknown>)[key];
}

const DELETED = Symbol('deleted');
type Pending = { id: string } | typeof DELETED;

interface TableChange {
  table: TableName;
  deleted: string[];
  written: { id: string }[];
}

/** Read-your-writes view over the database used inside a transaction. */
class WriteBuffer implements StorageTx {
  private readonly pending = new Map<TableName, Map<string, Pending>>();

  constructor(private readonly base: StorageTx) {}

  private of(table: TableName): Map<string, Pending> {
    let entries = this.pending.get(table);
    if (!entries) {
      entries = new Map();
      this.pending.set(table, entries);
    }
    return entries;
  }

  private merge<K extends TableName>(
    table: K,
    stored: Tables[K][],
    matches: (record: Tables[K]) => boolean,
  ): Tables[K][] {
    const entries = this.of(table);
    const result = stored.filter((record) => !entries.has(record.id));
    for (const entry of entries.values()) {
      if (entry !== DELETED && matches(entry as Tables[K])) {
        result.push(structuredClone(entry as Tables[K]));
      }
    }
    return result;
  }

  async get<K extends TableName>(table: K, id: string): Promise<Tables[K] | undefined> {
    const entry = this.of(table).get(id);
    if (entry === DELETED) return undefined;
    if (entry) return structuredClone(entry as Tables[K]);
    return this.base.get(table, id);
  }

  async getAll<K extends TableName>(table: K): Promise<Tables[K][]> {
    return this.merge(table, await this.base.getAll(table), () => true);
  }

  async findBy<K extends TableName>(table: K, index: string, value: string): Promise<Tables[K][]> {
    return this.merge(
      table,
      await this.base.findBy(table, index, value),
      (record) => field(record, index) === value,
    );
  }

  async put<K extends TableName>(table: K, record: Tables[K]): Promise<void> {
    for (const index of TABLE_SPECS[table].unique) {
      const value = field(record, index);
      if (typeof value !== 'string') continue;
      const holders = await this.findBy(table, index, value);
      if (holders.some((holder) => holder.id !== record.id)) {
        throw new UniqueConstraintError(table, index);
      }
    }
    const entries = this.of(table);
    entries.delete(record.id); // re-insert so commit order follows write order
    entries.set(record.id, structuredClone(record));
  }

  async delete<K extends TableName>(table: K, id: string): Promise<void> {
    const entries = this.of(table);
    entries.delete(id);
    entries.set(id, DELETED);
  }

  changes(): TableChange[] {
    const result: TableChange[] = [];
    for (const [table, entries] of this.pending) {
      const change: TableChange = { table, deleted: [], written: [] };
      for (const [id, entry] of entries) {
        if (entry === DELETED) change.deleted.push(id);
        else change.written.push(entry);
      }
      if (change.deleted.length + change.written.length > 0) result.push(change);
    }
    return result;
  }
}

export class IndexedDbStorage implements StorageAdapter {
  private readonly db: Dexie;
  /** Serialises transactions. */
  private queue: Promise<unknown> = Promise.resolve();

  constructor(name: string = DEFAULT_DATABASE_NAME) {
    this.db = new Dexie(name);
    for (const migration of MIGRATIONS) {
      const version = this.db.version(migration.version).stores(migration.stores);
      if (migration.upgrade) version.upgrade(migration.upgrade);
    }
  }

  /** Opens the database, running pending migrations. Throws when IndexedDB is unavailable. */
  async open(): Promise<void> {
    await this.db.open();
  }

  async get<K extends TableName>(table: K, id: string): Promise<Tables[K] | undefined> {
    return (await this.db.table(table).get(id)) as Tables[K] | undefined;
  }

  async getAll<K extends TableName>(table: K): Promise<Tables[K][]> {
    return (await this.db.table(table).toArray()) as Tables[K][];
  }

  async findBy<K extends TableName>(table: K, index: string, value: string): Promise<Tables[K][]> {
    const spec = TABLE_SPECS[table];
    if (!spec.indexes.includes(index) && !spec.unique.includes(index)) {
      throw new Error(`No index "${index}" on table "${table}"`);
    }
    return (await this.db.table(table).where(index).equals(value).toArray()) as Tables[K][];
  }

  async put<K extends TableName>(table: K, record: Tables[K]): Promise<void> {
    try {
      await this.db.table(table).put(record);
    } catch (error) {
      const index = uniqueIndexOf(table, error);
      if (index) throw new UniqueConstraintError(table, index);
      throw error;
    }
  }

  async delete<K extends TableName>(table: K, id: string): Promise<void> {
    await this.db.table(table).delete(id);
  }

  /**
   * Transactions are buffered: writes are collected in memory (reads see them) and then
   * committed in a single native IndexedDB transaction. This keeps the adapter independent
   * of IndexedDB's rule that a transaction dies as soon as foreign promises are awaited,
   * and makes every commit all-or-nothing. Transactions of this adapter never interleave.
   */
  transaction<T>(fn: (tx: StorageTx) => Promise<T>): Promise<T> {
    const run = async (): Promise<T> => {
      const buffer = new WriteBuffer(this);
      const result = await fn(buffer);
      await this.commit(buffer);
      return result;
    };
    const result = this.queue.then(run, run);
    this.queue = result.catch(() => undefined);
    return result;
  }

  private async commit(buffer: WriteBuffer): Promise<void> {
    const changes = buffer.changes();
    if (changes.length === 0) return;
    try {
      await this.db.transaction(
        'rw',
        changes.map((change) => change.table),
        () => {
          const operations: PromiseLike<unknown>[] = [];
          for (const change of changes) {
            const table = this.db.table(change.table);
            // Deletes first, so a unique key can move from a removed record to a new one.
            operations.push(table.bulkDelete(change.deleted), table.bulkPut(change.written));
          }
          return Dexie.Promise.all(operations);
        },
      );
    } catch (error) {
      for (const change of changes) {
        const index = uniqueIndexOf(change.table, error);
        if (index) throw new UniqueConstraintError(change.table, index);
      }
      throw error;
    }
  }

  async clear(): Promise<void> {
    await this.db.transaction('rw', this.db.tables, async () => {
      for (const table of this.db.tables) await table.clear();
    });
  }

  close(): void {
    this.db.close();
  }
}

export async function deleteDatabase(name: string = DEFAULT_DATABASE_NAME): Promise<void> {
  await Dexie.delete(name);
}
