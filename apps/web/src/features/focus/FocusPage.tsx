import { dayKey, FOCUS_XP_CAP_MINUTES, focusXp, type Language } from '@system/core';
import { Coffee, Maximize, Pause, Play, Square, X } from 'lucide-react';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { elapsedMs, remainingMs, useFocus } from '@/data/focus-store';
import { formatDateTime } from '@/data/format';
import { useFocusSessions, useQuests, useSettings } from '@/data/queries';
import { useNow } from '@/data/use-now';
import { Button } from '@/ui/Button';
import { cn } from '@/ui/cn';
import { Field, Input, Select } from '@/ui/Field';
import { PageHeader, Panel, PanelTitle } from '@/ui/Panel';
import { formatClock, useFinishFocus, useTick } from './FocusWatcher';

const PRESETS = [
  { focus: 25, rest: 5 },
  { focus: 50, rest: 10 },
] as const;

function Ring({ fraction, children }: { fraction: number; children: React.ReactNode }) {
  const radius = 46;
  const length = 2 * Math.PI * radius;
  return (
    <div className="relative mx-auto aspect-square w-full max-w-[20rem]">
      <svg viewBox="0 0 100 100" className="h-full w-full -rotate-90" aria-hidden="true">
        <circle cx="50" cy="50" r={radius} fill="none" stroke="var(--sys-line)" strokeWidth="2.5" />
        <circle
          cx="50"
          cy="50"
          r={radius}
          fill="none"
          stroke="var(--sys-primary)"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeDasharray={`${Math.min(1, fraction) * length} ${length}`}
          style={{ filter: 'drop-shadow(0 0 calc(4px * var(--sys-glow)) var(--sys-primary))' }}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center gap-1">
        {children}
      </div>
    </div>
  );
}

export function FocusPage() {
  const { t, i18n } = useTranslation();
  const language = i18n.language as Language;
  const settings = useSettings();
  const sessions = useFocusSessions();
  const quests = useQuests().filter((quest) => ['available', 'in_progress'].includes(quest.status));
  const { run, start, pause, resume, clear } = useFocus();
  const finish = useFinishFocus();
  const now = useTick(run !== null && run.pausedAt === null);
  const today = dayKey(useNow(), settings.timeZone);
  const panel = useRef<HTMLDivElement>(null);

  const [minutes, setMinutes] = useState('25');
  const [rest, setRest] = useState('5');
  const [questId, setQuestId] = useState('');
  const [quiet, setQuiet] = useState(true);

  const planned = Number.parseInt(minutes, 10);
  const restMinutes = Number.parseInt(rest, 10);
  const valid = planned >= 1 && planned <= 180 && restMinutes >= 0 && restMinutes <= 60;
  const todays = sessions.filter(
    (session) => dayKey(new Date(session.endedAt), settings.timeZone) === today,
  );
  const task = quests.find((quest) => quest.id === run?.questId);

  const total = run ? (run.phase === 'focus' ? run.plannedMinutes : run.breakMinutes) * 60_000 : 1;
  const left = run ? remainingMs(run, now) : 0;

  return (
    <div className="flex flex-col gap-4">
      <PageHeader title={t('nav.focus')} lead={t('focus.lead', { cap: FOCUS_XP_CAP_MINUTES })} />

      <Panel marked className="bg-solid p-5 sm:p-8" data-testid="focus-panel">
        <div ref={panel} className="flex flex-col items-center gap-5 bg-solid">
          {run ? (
            <>
              <Ring fraction={1 - left / total}>
                <span
                  className="glow-text font-display text-5xl font-semibold tabular-nums sm:text-6xl"
                  data-testid="focus-clock"
                >
                  {formatClock(left)}
                </span>
                <span className="text-sm text-muted">
                  {run.pausedAt !== null
                    ? t('focus.paused')
                    : t(run.phase === 'focus' ? 'focus.phase.focus' : 'focus.phase.break')}
                </span>
              </Ring>
              {run.phase === 'focus' && (
                <p className="max-w-md break-words text-center">
                  {task?.title ?? t('focus.noTask')}
                </p>
              )}
              <div className="flex flex-wrap justify-center gap-2">
                {run.phase === 'focus' ? (
                  <>
                    {run.pausedAt === null ? (
                      <Button onClick={pause}>
                        <Pause className="h-4 w-4" aria-hidden="true" />
                        {t('goals.pause')}
                      </Button>
                    ) : (
                      <Button variant="primary" onClick={resume}>
                        <Play className="h-4 w-4" aria-hidden="true" />
                        {t('focus.resume')}
                      </Button>
                    )}
                    <Button onClick={() => void finish(run)}>
                      <Square className="h-4 w-4" aria-hidden="true" />
                      {t('focus.finish')}
                    </Button>
                    <Button variant="ghost" onClick={clear}>
                      <X className="h-4 w-4" aria-hidden="true" />
                      {t('focus.discard')}
                    </Button>
                  </>
                ) : (
                  <Button onClick={clear}>
                    <Coffee className="h-4 w-4" aria-hidden="true" />
                    {t('focus.skipBreak')}
                  </Button>
                )}
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={t('focus.fullscreen')}
                  title={t('focus.fullscreen')}
                  onClick={() =>
                    document.fullscreenElement
                      ? void document.exitFullscreen()
                      : void panel.current?.requestFullscreen?.().catch(() => undefined)
                  }
                >
                  <Maximize className="h-4 w-4" aria-hidden="true" />
                </Button>
              </div>
              {run.phase === 'focus' && (
                <p className="text-sm tabular-nums text-muted">
                  {t('focus.earning', { xp: focusXp(Math.floor(elapsedMs(run, now) / 60_000)) })}
                </p>
              )}
            </>
          ) : (
            <form
              className="grid w-full max-w-xl gap-4"
              onSubmit={(event) => {
                event.preventDefault();
                if (valid) {
                  start({
                    questId: questId || null,
                    plannedMinutes: planned,
                    breakMinutes: restMinutes,
                    quiet,
                  });
                }
              }}
            >
              <div className="flex flex-wrap gap-2" role="group" aria-label={t('focus.presets')}>
                {PRESETS.map((preset) => (
                  <Button
                    key={preset.focus}
                    variant={
                      planned === preset.focus && restMinutes === preset.rest
                        ? 'primary'
                        : 'outline'
                    }
                    onClick={() => {
                      setMinutes(String(preset.focus));
                      setRest(String(preset.rest));
                    }}
                  >
                    {preset.focus} / {preset.rest}
                  </Button>
                ))}
              </div>
              <div className="grid grid-cols-2 gap-3">
                <Field label={t('focus.minutes')} htmlFor="focus-minutes">
                  <Input
                    id="focus-minutes"
                    type="number"
                    inputMode="numeric"
                    min={1}
                    max={180}
                    value={minutes}
                    onChange={(event) => setMinutes(event.target.value)}
                  />
                </Field>
                <Field label={t('focus.breakMinutes')} htmlFor="focus-break">
                  <Input
                    id="focus-break"
                    type="number"
                    inputMode="numeric"
                    min={0}
                    max={60}
                    value={rest}
                    onChange={(event) => setRest(event.target.value)}
                  />
                </Field>
              </div>
              <Field label={t('focus.task')} htmlFor="focus-task" hint={t('focus.taskHint')}>
                <Select
                  id="focus-task"
                  value={questId}
                  onChange={(event) => setQuestId(event.target.value)}
                >
                  <option value="">{t('focus.noTask')}</option>
                  {quests.map((quest) => (
                    <option key={quest.id} value={quest.id}>
                      {quest.title}
                    </option>
                  ))}
                </Select>
              </Field>
              <label className="flex min-h-11 cursor-pointer items-center gap-3">
                <input
                  type="checkbox"
                  className="h-5 w-5 accent-[var(--sys-primary)]"
                  checked={quiet}
                  onChange={(event) => setQuiet(event.target.checked)}
                />
                {t('focus.quiet')}
              </label>
              {!valid && (
                <p className="text-sm text-danger" role="alert">
                  {t('focus.invalid')}
                </p>
              )}
              <div>
                <Button variant="primary" type="submit" disabled={!valid}>
                  <Play className="h-4 w-4" aria-hidden="true" />
                  {t('focus.start')}
                </Button>
              </div>
            </form>
          )}
        </div>
      </Panel>

      <Panel className="p-5">
        <PanelTitle
          aside={
            <span className="text-sm tabular-nums text-muted" data-testid="focus-today">
              {t('focus.todaySummary', {
                count: todays.length,
                minutes: todays.reduce((sum, session) => sum + session.focusedMinutes, 0),
              })}
            </span>
          }
        >
          {t('focus.history')}
        </PanelTitle>
        {sessions.length === 0 ? (
          <p className="text-sm text-muted">{t('focus.historyEmpty')}</p>
        ) : (
          <ul className="flex flex-col divide-y divide-line/60 text-sm" data-testid="focus-history">
            {sessions.slice(0, 12).map((session) => (
              <li key={session.id} className="flex items-baseline gap-3 py-2">
                <span className="min-w-0 flex-1 truncate">
                  {session.label || t('focus.noTask')}
                </span>
                <span className="shrink-0 text-xs text-muted">
                  {formatDateTime(session.endedAt, language, settings.timeZone)}
                </span>
                <span
                  className={cn(
                    'w-20 shrink-0 text-right tabular-nums',
                    session.xpTransactionId ? 'text-primary' : 'text-muted',
                  )}
                >
                  {t('focus.minutesShort', { count: session.focusedMinutes })}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </div>
  );
}
