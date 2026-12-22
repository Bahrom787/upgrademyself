/**
 * In-memory StorageAdapter. Reference implementation of the port: used by unit tests
 * and as a fallback when IndexedDB is unavailable (data then lives until the tab closes).
 */
import type { TableName, Tables } from '../model';
import {
  TABLE_NAMES,
  TABLE_SPECS,
  UniqueConstraintError,
  type StorageAdapter,
  type StorageTx,
} from '../ports';

type Store = { [K in TableName]: Map<string, Tables[K]> };

function emptyStore(): Store {
  const store: Partial<Record<TableName, Map<string, unknown>>> = {};
  for (const name of TABLE_NAMES) store[name] = new Map();
  return store as Store;
}

function cloneStore(source: Store): Store {
  const copy: Partial<Record<TableName, Map<string, unknown>>> = {};
  for (const name of TABLE_NAMES) {
    const entries: [string, unknown][] = [...source[name].entries()];
    copy[name] = new Map(structuredClone(entries));
  }
  return copy as Store;
}

function field(record: object, key: string): unknown {
  return (record as Record<string, unknown>)[key];
}

export class MemoryStorage implements StorageAdapter {
  private store = emptyStore();
  /** Serialises transactions so they never interleave. */
  private queue: Promise<unknown> = Promise.resolve();

  async get<K extends TableName>(table: K, id: string): Promise<Tables[K] | undefined> {
    const record = this.store[table].get(id);
    return record === undefined ? undefined : structuredClone(record);
  }

  async getAll<K extends TableName>(table: K): Promise<Tables[K][]> {
    return structuredClone([...this.store[table].values()]);
  }

  async findBy<K extends TableName>(table: K, index: string, value: string): Promise<Tables[K][]> {
    const spec = TABLE_SPECS[table];
    if (!spec.indexes.includes(index) && !spec.unique.includes(index)) {
      throw new Error(`No index "${index}" on table "${table}"`);
    }
    const matches = [...this.store[table].values()].filter(
      (record) => field(record, index) === value,
    );
    return structuredClone(matches);
  }

  async put<K extends TableName>(table: K, record: Tables[K]): Promise<void> {
    for (const index of TABLE_SPECS[table].unique) {
      const value = field(record, index);
      for (const other of this.store[table].values()) {
        if (other.id !== record.id && field(other, index) === value) {
          throw new UniqueConstraintError(table, index);
        }
      }
    }
    (this.store[table] as Map<string, Tables[K]>).set(record.id, structuredClone(record));
  }

  async delete<K extends TableName>(table: K, id: string): Promise<void> {
    this.store[table].delete(id);
  }

  transaction<T>(fn: (tx: StorageTx) => Promise<T>): Promise<T> {
    const run = async (): Promise<T> => {
      const backup = cloneStore(this.store);
      try {
        return await fn(this);
      } catch (error) {
        this.store = backup;
        throw error;
      }
    };
    const result = this.queue.then(run, run);
    this.queue = result.catch(() => undefined);
    return result;
  }

  async clear(): Promise<void> {
    this.store = emptyStore();
  }

  close(): void {
    // Nothing to release.
  }
}
