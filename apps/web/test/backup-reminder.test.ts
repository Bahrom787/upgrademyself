import { describe, expect, it } from 'vitest';
import { backupReminderDue } from '../src/data/backup-reminder';

const now = new Date('2026-03-30T10:00:00Z');
const daysAgo = (days: number): string => new Date(now.getTime() - days * 86_400_000).toISOString();

describe('backup reminder', () => {
  it('never bothers an empty profile', () => {
    expect(
      backupReminderDue({ now, firstRecordAt: null, lastBackupAt: null, lastReminderAt: null }),
    ).toBe(false);
  });

  it('leaves a new profile alone for the first week', () => {
    const base = { now, lastBackupAt: null, lastReminderAt: null };
    expect(backupReminderDue({ ...base, firstRecordAt: daysAgo(3) })).toBe(false);
    expect(backupReminderDue({ ...base, firstRecordAt: daysAgo(8) })).toBe(true);
  });

  it('reminds when the last backup is two weeks old', () => {
    const base = { now, firstRecordAt: daysAgo(90), lastReminderAt: null };
    expect(backupReminderDue({ ...base, lastBackupAt: daysAgo(5) })).toBe(false);
    expect(backupReminderDue({ ...base, lastBackupAt: daysAgo(15) })).toBe(true);
  });

  it('does not repeat itself more often than every two weeks', () => {
    const base = { now, firstRecordAt: daysAgo(90), lastBackupAt: null };
    expect(backupReminderDue({ ...base, lastReminderAt: daysAgo(2) })).toBe(false);
    expect(backupReminderDue({ ...base, lastReminderAt: daysAgo(14) })).toBe(true);
  });
});
