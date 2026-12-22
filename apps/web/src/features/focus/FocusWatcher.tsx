import { Timer } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useLocation } from 'react-router';
import { useActions } from '@/data/actions';
import { elapsedMs, remainingMs, useFocus, type FocusRun } from '@/data/focus-store';
import { useUi } from '@/data/ui-store';

export function formatClock(ms: number): string {
  const seconds = Math.ceil(ms / 1000);
  return `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
}

/** Re-renders every second while a timer is running. */
export function useTick(active: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    setNow(Date.now());
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [active]);
  return now;
}

/** Records the focus phase of a run with the minutes actually spent. */
export function useFinishFocus() {
  const actions = useActions();
  const toBreak = useFocus((state) => state.toBreak);
  const setQuiet = useUi((state) => state.setQuiet);
  return async (run: FocusRun): Promise<void> => {
    const focusedMinutes = Math.floor(elapsedMs(run, Date.now()) / 60_000);
    setQuiet(false);
    toBreak();
    await actions.finishFocus({
      runId: run.runId,
      questId: run.questId,
      plannedMinutes: run.plannedMinutes,
      focusedMinutes,
      startedAt: new Date(run.startedAt),
    });
  };
}

/**
 * Lives in the app shell: keeps the timer going on every screen, finishes the session
 * when time is up, and shows a small indicator outside the focus page.
 */
export function FocusWatcher() {
  const { t } = useTranslation();
  const run = useFocus((state) => state.run);
  const clear = useFocus((state) => state.clear);
  const setQuiet = useUi((state) => state.setQuiet);
  const finish = useFinishFocus();
  const location = useLocation();
  const now = useTick(run !== null && run.pausedAt === null);
  const left = run ? remainingMs(run, now) : 0;

  useEffect(() => {
    setQuiet(Boolean(run && run.phase === 'focus' && run.quiet && run.pausedAt === null));
  }, [run, setQuiet]);

  useEffect(() => {
    if (!run || run.pausedAt !== null || left > 0) return;
    if (run.phase === 'focus') void finish(run);
    else clear();
    // `finish` is recreated every render; the run id and the remaining time are what matter.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [run, left, clear]);

  if (!run || location.pathname === '/focus') return null;
  return (
    <Link
      to="/focus"
      className="fixed bottom-20 left-3 z-30 inline-flex h-10 items-center gap-2 rounded-full border border-primary/60 bg-solid px-3 font-display text-sm tabular-nums text-primary shadow-lg shadow-black/30 lg:bottom-5 lg:left-auto lg:right-5"
      aria-label={t('focus.indicator', { time: formatClock(left) })}
      data-testid="focus-indicator"
    >
      <Timer className="h-4 w-4" aria-hidden="true" />
      {formatClock(left)}
    </Link>
  );
}
