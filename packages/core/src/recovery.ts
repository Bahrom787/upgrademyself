/**
 * Recovery mode: a planned rest. While it is on the app stops asking for anything.
 * XP, level, rank, achievements and habit history are never touched.
 */
import type { AppSettings } from './model';
import type { StorageAdapter } from './ports';
import { getSettings, saveSettings } from './settings';

/** Recovery counts as on until the planned return has passed. */
export function isRecovering(settings: AppSettings, now: Date): boolean {
  const { active, until } = settings.recovery;
  return active && (until === null || new Date(until) > now);
}

export interface StartRecoveryInput {
  /** Planned return, or null for an open-ended rest. */
  until: Date | null;
  note: string;
  /** Move deadlines that fall inside the rest to the return date. Needs `until`. */
  shiftDeadlines: boolean;
}

export async function startRecovery(
  storage: StorageAdapter,
  input: StartRecoveryInput,
  now: Date,
): Promise<{ settings: AppSettings; shifted: number }> {
  if (input.until && input.until <= now) throw new RangeError('The return date must be ahead');
  const settings = await saveSettings(
    storage,
    {
      recovery: {
        active: true,
        startedAt: now.toISOString(),
        until: input.until?.toISOString() ?? null,
        note: input.note.slice(0, 1000),
      },
    },
    now,
  );

  let shifted = 0;
  const until = input.until;
  if (input.shiftDeadlines && until) {
    shifted = await storage.transaction(async (tx) => {
      let count = 0;
      for (const quest of await tx.getAll('quests')) {
        if (quest.status === 'completed' || quest.status === 'archived' || !quest.deadline) {
          continue;
        }
        const deadline = new Date(quest.deadline);
        if (deadline >= now && deadline < until) {
          await tx.put('quests', {
            ...quest,
            deadline: until.toISOString(),
            updatedAt: now.toISOString(),
          });
          count += 1;
        }
      }
      return count;
    });
  }
  return { settings, shifted };
}

export async function endRecovery(storage: StorageAdapter, now: Date): Promise<AppSettings> {
  const current = await getSettings(storage, now);
  return saveSettings(
    storage,
    { recovery: { ...current.recovery, active: false, until: null } },
    now,
  );
}
