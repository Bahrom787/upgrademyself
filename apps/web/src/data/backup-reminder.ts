import { create } from 'zustand';

const LAST_BACKUP_KEY = 'system.last-backup';
const LAST_REMINDER_KEY = 'system.backup-reminded';
const DAY_MS = 86_400_000;
/** A new profile is left alone for a week; after that, a reminder at most every two weeks. */
export const FIRST_REMINDER_DAYS = 7;
export const REMINDER_EVERY_DAYS = 14;

const read = (key: string): string | null => {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
};
const write = (key: string, value: string): void => {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Private mode or a full disk: the reminder simply stays as it was.
  }
};

/**
 * Whether it is time to remind about a backup. Dates are ISO strings; `firstRecordAt` is
 * the oldest saved activity, null for an empty profile — there is nothing to lose yet.
 */
export function backupReminderDue(input: {
  now: Date;
  firstRecordAt: string | null;
  lastBackupAt: string | null;
  lastReminderAt: string | null;
}): boolean {
  const { now, firstRecordAt, lastBackupAt, lastReminderAt } = input;
  if (!firstRecordAt) return false;
  const daysSince = (iso: string): number => (now.getTime() - new Date(iso).getTime()) / DAY_MS;
  if (lastReminderAt && daysSince(lastReminderAt) < REMINDER_EVERY_DAYS) return false;
  return lastBackupAt
    ? daysSince(lastBackupAt) >= REMINDER_EVERY_DAYS
    : daysSince(firstRecordAt) >= FIRST_REMINDER_DAYS;
}

/** When a backup file was last saved from this browser. Kept on the device, not in the data. */
export const useBackupInfo = create<{ lastBackupAt: string | null }>(() => ({
  lastBackupAt: read(LAST_BACKUP_KEY),
}));

export function markBackupSaved(now: Date): void {
  write(LAST_BACKUP_KEY, now.toISOString());
  useBackupInfo.setState({ lastBackupAt: now.toISOString() });
}

export const lastReminderAt = (): string | null => read(LAST_REMINDER_KEY);
export const markReminded = (now: Date): void => write(LAST_REMINDER_KEY, now.toISOString());
