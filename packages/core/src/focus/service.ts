/**
 * Focus sessions. XP is earned for focused minutes, capped per session: long sessions
 * without a break are never worth more, so taking breaks is always the better strategy.
 */
import type { FocusSession } from '../model';
import type { StorageAdapter } from '../ports';
import { awardXp, type XpChange } from '../progression/ledger';

/** XP per focused minute. */
export const FOCUS_XP_PER_MINUTE = 1;
/** Minutes of a single session that count toward XP. */
export const FOCUS_XP_CAP_MINUTES = 50;
/** Sessions shorter than this are recorded but earn nothing. */
export const FOCUS_MIN_MINUTES = 5;

export function focusXp(focusedMinutes: number): number {
  if (!Number.isFinite(focusedMinutes) || focusedMinutes < FOCUS_MIN_MINUTES) return 0;
  return Math.floor(Math.min(focusedMinutes, FOCUS_XP_CAP_MINUTES)) * FOCUS_XP_PER_MINUTE;
}

export interface FinishFocusInput {
  /** Unique id of the timer run, so the same session can never be recorded twice. */
  runId: string;
  questId: string | null;
  plannedMinutes: number;
  focusedMinutes: number;
  startedAt: Date;
}

export interface FocusResult {
  outcome: 'recorded' | 'duplicate';
  session: FocusSession;
  xp: XpChange | null;
}

/** Records a finished focus session and awards its XP to the task's skills. */
export async function finishFocusSession(
  storage: StorageAdapter,
  input: FinishFocusInput,
  now: Date,
): Promise<FocusResult> {
  return storage.transaction(async (tx) => {
    const id = `focus-${input.runId}`;
    const existing = await tx.get('focusSessions', id);
    if (existing) return { outcome: 'duplicate', session: existing, xp: null };

    const quest = input.questId ? await tx.get('quests', input.questId) : undefined;
    const plannedMinutes = Math.max(1, Math.min(600, Math.floor(input.plannedMinutes)));
    // A timer left running past its end (the app was closed) never counts more than planned.
    const focusedMinutes = Math.max(0, Math.min(plannedMinutes, Math.floor(input.focusedMinutes)));
    const amount = focusXp(focusedMinutes);

    let xp: XpChange | null = null;
    if (amount > 0) {
      const skillIds = (
        await Promise.all((quest?.skillIds ?? []).map((item) => tx.get('skills', item)))
      )
        .filter((skill) => skill !== undefined)
        .map((skill) => skill.id);
      xp = await awardXp(tx, {
        amount,
        sourceKind: 'focus',
        sourceId: id,
        idempotencyKey: `focus-session:${id}`,
        attribute: 'focus',
        classId: quest?.classId ?? null,
        skillIds,
        note: quest?.title ?? '',
        now,
      });
    }

    const session: FocusSession = {
      id,
      questId: quest?.id ?? null,
      label: quest?.title ?? '',
      plannedMinutes,
      focusedMinutes,
      startedAt: input.startedAt.toISOString(),
      endedAt: now.toISOString(),
      xpTransactionId: xp?.transaction.id ?? null,
    };
    await tx.put('focusSessions', session);
    return { outcome: 'recorded', session, xp };
  });
}

export async function deleteFocusSession(storage: StorageAdapter, id: string): Promise<void> {
  await storage.delete('focusSessions', id);
}
