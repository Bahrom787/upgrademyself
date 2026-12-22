import { MemoryStorage, type StorageAdapter } from '@system/core';
import { DEFAULT_DATABASE_NAME, IndexedDbStorage } from './indexeddb';

export interface OpenedStorage {
  storage: StorageAdapter;
  /** `memory` means IndexedDB could not be opened: data will not survive a reload. */
  kind: 'indexeddb' | 'memory';
  error?: unknown;
}

/**
 * Opens persistent storage, falling back to in-memory storage when IndexedDB is blocked
 * (some private-browsing modes). The caller must tell the user about the fallback.
 */
export async function openStorage(name: string = DEFAULT_DATABASE_NAME): Promise<OpenedStorage> {
  try {
    const storage = new IndexedDbStorage(name);
    await storage.open();
    return { storage, kind: 'indexeddb' };
  } catch (error) {
    return { storage: new MemoryStorage(), kind: 'memory', error };
  }
}
