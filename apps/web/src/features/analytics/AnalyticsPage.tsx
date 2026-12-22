import {
  addDays,
  buildAnalytics,
  dayKey,
  type ActivityData,
  type AnalyticsBucket,
  type Language,
} from '@system/core';
import { useId, useMemo, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Bar, BarChart, CartesianGrid, ReferenceLine, Tooltip, XAxis, YAxis } from 'recharts';
import { ResponsiveContainer } from 'recharts';
import { formatDay, formatNumber } from '@/data/format';
import {
  useCompletions,
  useFocusSessions,
  useHabitCompletions,
  useReadingSessions,
  useSettings,
  useSkills,
  useXpLedger,
} from '@/data/queries';
import { useNow } from '@/data/use-now';
import { Button } from '@/ui/Button';
import { cn } from '@/ui/cn';
import { EmptyState, PageHeader, Panel, PanelTitle } from '@/ui/Panel';

const RANGES = [7, 30, 90, 365] as const;
type Range = (typeof RANGES)[number];
type Measure = 'xp' | 'quests' | 'focusMinutes' | 'habitMarks';

const LOCALES: Record<Language, string> = { ru: 'ru-RU', en: 'en-GB', uz: 'uz-Latn-UZ' };
/** Local calendar day → a date that formats as that day in UTC. */
const noon = (day: string): string => `${day}T12:00:00Z`;

function useLabels() {
  const { i18n } = useTranslation();
  const language = i18n.language as Language;
  return useMemo(() => {
    const day = (value: string) => formatDay(noon(value), language, 'UTC');
    return {
      language,
      number: (value: number) => formatNumber(value, language),
      day,
      bucket: (bucket: Pick<AnalyticsBucket, 'from' | 'to'>) =>
        bucket.from === bucket.to ? day(bucket.from) : `${day(bucket.from)} – ${day(bucket.to)}`,
      weekday: (weekday: number) =>
        // 1 January 2024 was a Monday.
        new Intl.DateTimeFormat(LOCALES[language], { weekday: 'long', timeZone: 'UTC' }).format(
          new Date(Date.UTC(2024, 0, weekday)),
        ),
    };
  }, [language]);
}

/** One number with what it is and how it compares with the days before. */
function StatTile({
  label,
  value,
  delta,
  deltaLabel,
  testId,
}: {
  label: string;
  value: string;
  delta: number;
  deltaLabel: string;
  testId: string;
}) {
  return (
    <div className="sys-window flex flex-col gap-1 p-4">
      <p className="text-sm text-muted">{label}</p>
      <p className="font-sans text-3xl font-semibold" data-testid={testId}>
        {value}
      </p>
      {/* A smaller number than before is not a failure, so it is never shown as one. */}
      <p className="text-xs text-muted">
        {delta > 0 ? '+' : delta < 0 ? '−' : ''}
        {deltaLabel}
      </p>
    </div>
  );
}

interface TipProps {
  active?: boolean;
  payload?: readonly { payload?: AnalyticsBucket }[];
}

function ColumnChart({
  buckets,
  measure,
  title,
  unit,
  height,
}: {
  buckets: readonly AnalyticsBucket[];
  measure: Measure;
  title: string;
  unit: string;
  height: number;
}) {
  const labels = useLabels();
  const titleId = useId();
  const tip = ({ active, payload }: TipProps): ReactNode => {
    const bucket = payload?.[0]?.payload;
    if (!active || !bucket) return null;
    return (
      <div className="sys-window bg-solid px-3 py-2 text-sm shadow-lg shadow-black/30">
        <p className="font-semibold tabular-nums">
          {labels.number(bucket[measure])} {unit}
        </p>
        <p className="text-xs text-muted">{labels.bucket(bucket)}</p>
      </div>
    );
  };
  const tick = { fill: 'var(--sys-muted)', fontSize: 12 };
  const peak = Math.max(0, ...buckets.map((bucket) => bucket[measure]));
  return (
    <figure className="m-0 min-w-0" aria-labelledby={titleId}>
      <figcaption id={titleId} className="mb-2 text-sm text-muted">
        {title}
      </figcaption>
      {/* The height covers the plot and the date labels under it. */}
      <div style={{ height }} data-testid={`chart-${measure}`}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart
            data={buckets as AnalyticsBucket[]}
            margin={{ top: 8, right: 4, bottom: 0, left: 0 }}
            barCategoryGap={2}
          >
            <CartesianGrid vertical={false} stroke="var(--sys-line)" strokeWidth={1} />
            <XAxis
              dataKey="from"
              tickFormatter={labels.day}
              tick={tick}
              tickLine={false}
              axisLine={{ stroke: 'var(--sys-line)' }}
              interval="preserveStartEnd"
              minTickGap={24}
              height={24}
            />
            <YAxis
              tick={tick}
              tickLine={false}
              axisLine={false}
              allowDecimals={false}
              // Counts of one or two get an axis of their own size, not an empty 0–4.
              domain={[(min: number) => Math.min(0, min), (max: number) => Math.max(1, max)]}
              tickCount={Math.min(5, Math.max(2, peak + 1))}
              width={44}
              tickFormatter={(value: number) => labels.number(value)}
            />
            <ReferenceLine y={0} stroke="var(--sys-line)" />
            <Tooltip
              content={tip}
              cursor={{
                fill: 'color-mix(in srgb, var(--sys-primary) 12%, transparent)',
                stroke: 'none',
              }}
              isAnimationActive={false}
            />
            <Bar
              dataKey={measure}
              fill="var(--sys-primary)"
              radius={[4, 4, 0, 0]}
              maxBarSize={24}
              isAnimationActive={false}
            />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </figure>
  );
}

/** A name, a bar and a figure per row: the figures are on the page, not only on hover. */
function BarRows({
  rows,
  unit,
  testId,
}: {
  rows: readonly { key: string; label: string; value: number }[];
  unit: string;
  testId: string;
}) {
  const labels = useLabels();
  const max = Math.max(1, ...rows.map((row) => row.value));
  return (
    <ul className="flex flex-col gap-2.5" data-testid={testId}>
      {rows.map((row) => (
        <li key={row.key} className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-3">
          <span className="min-w-0 break-words text-sm">{row.label}</span>
          <span className="text-sm tabular-nums text-muted">
            {labels.number(row.value)} {unit}
          </span>
          <span className="col-span-2 mt-1 h-2 rounded-r bg-line/40" aria-hidden="true">
            <span
              className="block h-full rounded-r bg-primary"
              style={{ width: `${Math.max(0, (row.value / max) * 100)}%` }}
            />
          </span>
        </li>
      ))}
    </ul>
  );
}

export function AnalyticsPage() {
  const { t } = useTranslation();
  const labels = useLabels();
  const settings = useSettings();
  const skills = useSkills();
  const data: ActivityData = {
    completions: useCompletions(),
    focusSessions: useFocusSessions(),
    habitCompletions: useHabitCompletions(),
    readingSessions: useReadingSessions(),
    ledger: useXpLedger(),
    timeZone: settings.timeZone,
  };
  const [range, setRange] = useState<Range>(30);
  const [table, setTable] = useState(false);
  const today = dayKey(useNow(), settings.timeZone);
  const stats = buildAnalytics(data, skills, addDays(today, 1 - range), today);
  const { totals, previous } = stats;
  const hasRecords = data.ledger.length > 0;

  const before = t('analytics.before', { count: range });
  const tile = (measure: keyof typeof totals) => ({
    label: t(`analytics.total.${measure}`),
    value: labels.number(totals[measure]),
    delta: totals[measure] - previous[measure],
    deltaLabel: `${labels.number(Math.abs(totals[measure] - previous[measure]))} ${before}`,
    testId: `total-${measure}`,
  });
  const per = t(`analytics.per.${stats.bucketSize}`);

  return (
    <div className="flex flex-col gap-4">
      <PageHeader title={t('nav.analytics')} lead={t('analytics.lead')} />

      {/* One filter row scopes everything below it. */}
      <div
        className="flex max-w-full self-start overflow-x-auto rounded-[calc(var(--sys-radius)*0.7)] border border-line p-0.5"
        role="group"
        aria-label={t('analytics.rangeLabel')}
      >
        {RANGES.map((days) => (
          <button
            key={days}
            type="button"
            aria-pressed={range === days}
            className={cn(
              'h-10 shrink-0 rounded-[calc(var(--sys-radius)*0.5)] px-3 text-sm',
              range === days ? 'bg-primary/15 text-primary' : 'text-muted hover:text-fg',
            )}
            onClick={() => setRange(days)}
          >
            {t(`analytics.range.${days}`)}
          </button>
        ))}
      </div>

      {!hasRecords ? (
        <EmptyState title={t('analytics.empty.title')} hint={t('analytics.empty.hint')} />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
            <div className="col-span-2 lg:col-span-1">
              <StatTile {...tile('xp')} />
            </div>
            <StatTile {...tile('quests')} />
            <StatTile {...tile('focusMinutes')} />
            <StatTile {...tile('habitMarks')} />
            <StatTile {...tile('activeDays')} />
          </div>

          <Panel className="p-5">
            <PanelTitle
              aside={
                <Button size="sm" aria-pressed={table} onClick={() => setTable(!table)}>
                  {t(table ? 'analytics.showCharts' : 'analytics.showTable')}
                </Button>
              }
            >
              {t('analytics.overTime')}
            </PanelTitle>
            {table ? (
              <div className="max-h-[28rem] overflow-auto">
                <table className="w-full text-sm" data-testid="analytics-table">
                  <thead className="text-left text-muted">
                    <tr>
                      <th scope="col" className="py-1.5 pr-3 font-normal">
                        {t(`analytics.column.${stats.bucketSize}`)}
                      </th>
                      {(['xp', 'quests', 'focusMinutes', 'habitMarks'] as const).map((measure) => (
                        <th
                          key={measure}
                          scope="col"
                          className="py-1.5 pl-3 text-right font-normal"
                        >
                          {t(`analytics.total.${measure}`)}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="tabular-nums">
                    {stats.buckets.map((bucket) => (
                      <tr key={bucket.from} className="border-t border-line/60">
                        <th
                          scope="row"
                          className="whitespace-nowrap py-1.5 pr-3 text-left font-normal"
                        >
                          {labels.bucket(bucket)}
                        </th>
                        <td className="py-1.5 pl-3 text-right">{labels.number(bucket.xp)}</td>
                        <td className="py-1.5 pl-3 text-right">{labels.number(bucket.quests)}</td>
                        <td className="py-1.5 pl-3 text-right">
                          {labels.number(bucket.focusMinutes)}
                        </td>
                        <td className="py-1.5 pl-3 text-right">
                          {labels.number(bucket.habitMarks)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="flex flex-col gap-6">
                <ColumnChart
                  buckets={stats.buckets}
                  measure="xp"
                  title={`${t('analytics.total.xp')} ${per}`}
                  unit="XP"
                  height={240}
                />
                <div className="grid gap-6 lg:grid-cols-3">
                  <ColumnChart
                    buckets={stats.buckets}
                    measure="quests"
                    title={`${t('analytics.total.quests')} ${per}`}
                    unit={t('analytics.unit.quests')}
                    height={150}
                  />
                  <ColumnChart
                    buckets={stats.buckets}
                    measure="focusMinutes"
                    title={`${t('analytics.total.focusMinutes')} ${per}`}
                    unit={t('analytics.unit.minutes')}
                    height={150}
                  />
                  <ColumnChart
                    buckets={stats.buckets}
                    measure="habitMarks"
                    title={`${t('analytics.total.habitMarks')} ${per}`}
                    unit={t('analytics.unit.marks')}
                    height={150}
                  />
                </div>
              </div>
            )}
          </Panel>

          <div className="grid gap-4 lg:grid-cols-2 lg:items-start">
            <Panel className="p-5">
              <PanelTitle>{t('analytics.bySource')}</PanelTitle>
              {stats.bySource.length === 0 ? (
                <p className="text-sm text-muted">{t('analytics.nothing')}</p>
              ) : (
                <BarRows
                  testId="by-source"
                  unit="XP"
                  rows={stats.bySource.map((row) => ({
                    key: row.source,
                    label: t(`ledger.source.${row.source}`),
                    value: row.xp,
                  }))}
                />
              )}
            </Panel>
            <Panel className="p-5">
              <PanelTitle>{t('analytics.byWeekday')}</PanelTitle>
              <BarRows
                testId="by-weekday"
                unit="XP"
                rows={stats.byWeekday.map((row) => ({
                  key: String(row.weekday),
                  label: labels.weekday(row.weekday),
                  value: Math.max(0, row.average),
                }))}
              />
              <p className="mt-3 text-sm text-muted">{t('analytics.byWeekdayHint')}</p>
            </Panel>
            <Panel className="p-5">
              <PanelTitle>{t('analytics.bySkill')}</PanelTitle>
              {stats.bySkill.length === 0 ? (
                <p className="text-sm text-muted">{t('analytics.noSkills')}</p>
              ) : (
                <BarRows
                  testId="by-skill"
                  unit="XP"
                  rows={stats.bySkill.slice(0, 8).map((row) => ({
                    key: row.skillId,
                    label: row.name,
                    value: row.xp,
                  }))}
                />
              )}
            </Panel>
            <Panel className="p-5">
              <PanelTitle>{t('analytics.byAttribute')}</PanelTitle>
              {stats.byAttribute.length === 0 ? (
                <p className="text-sm text-muted">{t('analytics.nothing')}</p>
              ) : (
                <BarRows
                  testId="by-attribute"
                  unit="XP"
                  rows={stats.byAttribute.map((row) => ({
                    key: row.attribute,
                    label: t(`attribute.${row.attribute}`),
                    value: row.xp,
                  }))}
                />
              )}
              <p className="mt-3 text-sm text-muted">{t('analytics.attributeHint')}</p>
            </Panel>
          </div>
        </>
      )}
    </div>
  );
}
