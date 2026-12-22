/**
 * Storage port. The core never talks to IndexedDB or SQLite directly — every platform
 * supplies an adapter that satisfies this interface (see packages/storage).
 */
import type { TableName, Tables } from './model';

/**
 * 1 — initial tables.
 * 2 — `skills` table; `skillIds` on quests and XP transactions.
 * 3 — `goals` and `campaigns` tables; `goalId`, `campaignId`, `stageId` on quests.
 */
export const SCHEMA_VERSION = 3;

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
};

export const TABLE_NAMES = Object.keys(TABLE_SPECS) as TableName[];

/** Tables that existed in each schema version — needed to verify old backups. */
export const TABLES_BY_VERSION: Readonly<Record<number, readonly TableName[]>> = {
  1: TABLE_NAMES.filter((name) => !['skills', 'goals', 'campaigns'].includes(name)),
  2: TABLE_NAMES.filter((name) => !['goals', 'campaigns'].includes(name)),
  3: TABLE_NAMES,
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
