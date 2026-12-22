/**
 * The running focus timer. Kept in localStorage so it survives a reload or restart;
 * finished sessions go to the database through actions.finishFocus().
 */
import { create } from 'zustand';

export interface FocusRun {
  runId: string;
  questId: string | null;
  phase: 'focus' | 'break';
  plannedMinutes: number;
  breakMinutes: number;
  /** Start of the current phase, epoch ms. */
  startedAt: number;
  pausedAt: number | null;
  pausedTotalMs: number;
  quiet: boolean;
}

const KEY = 'system.focus-run';

function load(): FocusRun | null {
  try {
    const raw = window.localStorage.getItem(KEY);
    const run = raw ? (JSON.parse(raw) as FocusRun) : null;
    return run && typeof run.runId === 'string' && typeof run.startedAt === 'number' ? run : null;
  } catch {
    return null;
  }
}

function save(run: FocusRun | null): void {
  try {
    if (run) window.localStorage.setItem(KEY, JSON.stringify(run));
    else window.localStorage.removeItem(KEY);
  } catch {
    // Storage may be unavailable; the timer then lives until the tab closes.
  }
}

/** Milliseconds spent in the current phase, pauses excluded. */
export function elapsedMs(run: FocusRun, now: number): number {
  return Math.max(0, (run.pausedAt ?? now) - run.startedAt - run.pausedTotalMs);
}

export function remainingMs(run: FocusRun, now: number): number {
  const total = (run.phase === 'focus' ? run.plannedMinutes : run.breakMinutes) * 60_000;
  return Math.max(0, total - elapsedMs(run, now));
}

interface FocusState {
  run: FocusRun | null;
  start: (options: Pick<FocusRun, 'questId' | 'plannedMinutes' | 'breakMinutes' | 'quiet'>) => void;
  pause: () => void;
  resume: () => void;
  /** Switches to the break phase, or clears the run when there is no break. */
  toBreak: () => void;
  clear: () => void;
}

export const useFocus = create<FocusState>((set, get) => {
  const commit = (run: FocusRun | null): void => {
    save(run);
    set({ run });
  };
  return {
    run: load(),
    start: (options) =>
      commit({
        ...options,
        runId: crypto.randomUUID(),
        phase: 'focus',
        startedAt: Date.now(),
        pausedAt: null,
        pausedTotalMs: 0,
      }),
    pause: () => {
      const { run } = get();
      if (run && run.pausedAt === null) commit({ ...run, pausedAt: Date.now() });
    },
    resume: () => {
      const { run } = get();
      if (run?.pausedAt != null) {
        commit({
          ...run,
          pausedAt: null,
          pausedTotalMs: run.pausedTotalMs + (Date.now() - run.pausedAt),
        });
      }
    },
    toBreak: () => {
      const { run } = get();
      if (!run || run.breakMinutes <= 0) return commit(null);
      commit({ ...run, phase: 'break', startedAt: Date.now(), pausedAt: null, pausedTotalMs: 0 });
    },
    clear: () => commit(null),
  };
});
