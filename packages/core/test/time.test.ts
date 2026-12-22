import { describe, expect, it } from 'vitest';
import { dayKey, isValidTimeZone, monthKey, periodKey, weekKey } from '../src';

const TASHKENT = 'Asia/Tashkent'; // UTC+5

describe('period keys', () => {
  it('uses the calendar day of the given time zone', () => {
    const lateUtc = new Date('2026-03-10T20:30:00Z'); // 01:30 next day in Tashkent
    expect(dayKey(lateUtc, 'UTC')).toBe('2026-03-10');
    expect(dayKey(lateUtc, TASHKENT)).toBe('2026-03-11');
  });

  it('computes ISO weeks, including year boundaries', () => {
    expect(weekKey(new Date('2026-01-01T12:00:00Z'), 'UTC')).toBe('2026-W01');
    expect(weekKey(new Date('2027-01-01T12:00:00Z'), 'UTC')).toBe('2026-W53');
    expect(weekKey(new Date('2024-12-30T12:00:00Z'), 'UTC')).toBe('2025-W01');
    // Sunday evening UTC is already Monday in Tashkent → next ISO week.
    const sundayNight = new Date('2026-03-08T20:00:00Z');
    expect(weekKey(sundayNight, 'UTC')).toBe('2026-W10');
    expect(weekKey(sundayNight, TASHKENT)).toBe('2026-W11');
  });

  it('computes month keys', () => {
    expect(monthKey(new Date('2026-01-31T21:00:00Z'), TASHKENT)).toBe('2026-02');
  });

  it('maps recurrence to a period', () => {
    const date = new Date('2026-05-20T06:00:00Z');
    expect(periodKey('none', date, 'UTC')).toBe('once');
    expect(periodKey('daily', date, 'UTC')).toBe('2026-05-20');
    expect(periodKey('weekly', date, 'UTC')).toBe('2026-W21');
    expect(periodKey('monthly', date, 'UTC')).toBe('2026-05');
  });

  it('validates time zones', () => {
    expect(isValidTimeZone(TASHKENT)).toBe(true);
    expect(isValidTimeZone('Mars/Olympus')).toBe(false);
  });
});
