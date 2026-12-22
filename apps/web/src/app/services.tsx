import { initializeProfile, type StorageAdapter } from '@system/core';
import { openStorage } from '@system/storage';
import { createContext, useContext } from 'react';

export interface Services {
  storage: StorageAdapter;
  /** `memory` = IndexedDB is unavailable; data is lost when the tab closes. */
  storageKind: 'indexeddb' | 'memory';
}

let pending: Promise<Services> | null = null;

/** Opens local storage and makes sure a profile exists. Runs once per page load. */
export function loadServices(): Promise<Services> {
  pending ??= (async () => {
    const opened = await openStorage();
    await initializeProfile(opened.storage, new Date());
    return { storage: opened.storage, storageKind: opened.kind };
  })();
  return pending;
}

export const ServicesContext = createContext<Services | null>(null);

export function useServices(): Services {
  const services = useContext(ServicesContext);
  if (!services) throw new Error('Services are not ready');
  return services;
}
