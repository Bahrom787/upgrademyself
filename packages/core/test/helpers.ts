import {
  initializeProfile,
  MemoryStorage,
  saveSettings,
  type QuestInput,
  type StorageAdapter,
} from '../src';

export const T0 = new Date('2026-03-10T05:00:00Z'); // 10:00 in Tashkent

export async function freshProfile(): Promise<StorageAdapter> {
  const storage = new MemoryStorage();
  await initializeProfile(storage, T0);
  await saveSettings(storage, { timeZone: 'Asia/Tashkent' }, T0);
  return storage;
}

export function questInput(overrides: Partial<QuestInput> = {}): QuestInput {
  return {
    title: 'Solve 20 SAT Math problems',
    description: '',
    category: 'SAT',
    type: 'learning',
    difficulty: 'normal',
    priority: 'medium',
    status: 'available',
    xpReward: 80,
    creditReward: 15,
    attribute: 'logic',
    classId: null,
    subtasks: [],
    tags: [],
    notes: '',
    deadline: null,
    estimateMinutes: 60,
    recurrence: 'none',
    ...overrides,
  };
}

export async function ledgerSum(storage: StorageAdapter): Promise<{ xp: number; credits: number }> {
  const xp = (await storage.getAll('xpTransactions')).reduce((sum, item) => sum + item.amount, 0);
  const credits = (await storage.getAll('currencyTransactions')).reduce(
    (sum, item) => sum + item.amount,
    0,
  );
  return { xp, credits };
}
