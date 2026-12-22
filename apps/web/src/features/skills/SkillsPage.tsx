import { catalogEntries, SKILL_CATEGORIES, type SkillCategoryId } from '@system/core';
import { Download, Flame, List, Network, Plus, Search, Sparkles, Upload } from 'lucide-react';
import { lazy, Suspense, useMemo, useRef, useState, type ChangeEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { useActions } from '@/data/actions';
import { useCosmetics, useSkillViews } from '@/data/queries';
import { useUi } from '@/data/ui-store';
import { Button } from '@/ui/Button';
import { cn } from '@/ui/cn';
import { Dialog } from '@/ui/Dialog';
import { Chip, Input, Select } from '@/ui/Field';
import { EmptyState, PageHeader, Skeleton } from '@/ui/Panel';
import { SkillRing } from './SkillRing';
import { categoryLabel, groupByCategory, STATE_TONES } from './skill-view';

// React Flow is only needed for the map view.
const SkillMap = lazy(() => import('./SkillMap'));

type View = 'map' | 'list';
const MAX_IMPORT_BYTES = 5 * 1024 * 1024;

function StarterDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useTranslation();
  const actions = useActions();
  const [selected, setSelected] = useState<SkillCategoryId[]>([...SKILL_CATEGORIES]);
  const counts = useMemo(
    () =>
      Object.fromEntries(
        SKILL_CATEGORIES.map((id) => [id, catalogEntries([id], 'en').length]),
      ) as Record<SkillCategoryId, number>,
    [],
  );

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => !next && onClose()}
      title={t('skills.starter.title')}
      description={t('skills.starter.body')}
      size="sm"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button
            variant="primary"
            disabled={selected.length === 0}
            onClick={() => {
              onClose();
              void actions.addStarterSkills(selected);
            }}
          >
            {t('skills.starter.action')}
          </Button>
        </>
      }
    >
      <ul className="flex flex-col gap-1">
        {SKILL_CATEGORIES.map((id) => (
          <li key={id}>
            <label className="flex min-h-11 cursor-pointer items-center gap-3">
              <input
                type="checkbox"
                className="h-5 w-5 shrink-0 accent-[var(--sys-primary)]"
                checked={selected.includes(id)}
                onChange={(event) =>
                  setSelected((current) =>
                    event.target.checked ? [...current, id] : current.filter((item) => item !== id),
                  )
                }
              />
              <span className="flex-1">{t(`skills.category.${id}`)}</span>
              <span className="tabular-nums text-muted">{counts[id]}</span>
            </label>
          </li>
        ))}
      </ul>
    </Dialog>
  );
}

export function SkillsPage() {
  const { t } = useTranslation();
  const views = useSkillViews();
  const actions = useActions();
  const openSkillEditor = useUi((state) => state.openSkillEditor);
  const openSkillDetail = useUi((state) => state.openSkillDetail);
  const fileInput = useRef<HTMLInputElement>(null);

  const [view, setView] = useState<View>('map');
  const { visuals } = useCosmetics();
  const [heat, setHeat] = useState(false);
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('');
  const [starterOpen, setStarterOpen] = useState(false);
  const [importError, setImportError] = useState(false);

  const categories = useMemo(() => groupByCategory(views).map(([id]) => id), [views]);
  const matching = useMemo(() => {
    const needle = search.trim().toLowerCase();
    return views.filter(
      (item) =>
        (!category || item.skill.category === category) &&
        (!needle || `${item.skill.name} ${item.skill.description}`.toLowerCase().includes(needle)),
    );
  }, [views, search, category]);
  const filtered = Boolean(search.trim() || category);
  const highlighted = useMemo(
    () => (filtered ? new Set(matching.map((item) => item.skill.id)) : null),
    [filtered, matching],
  );
  const started = views.filter((item) => item.state === 'active').length;

  const onFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    setImportError(false);
    if (!file) return;
    let raw: unknown = null;
    if (file.size <= MAX_IMPORT_BYTES) {
      try {
        raw = JSON.parse(await file.text());
      } catch {
        raw = null;
      }
    }
    if (!(await actions.importSkillTree(raw))) setImportError(true);
  };

  return (
    <>
      <PageHeader
        title={t('nav.skills')}
        lead={
          views.length > 0
            ? t('skills.summary', { total: views.length, started })
            : t('skills.lead')
        }
        actions={
          <>
            <Button onClick={() => setStarterOpen(true)}>
              <Sparkles className="h-4 w-4" aria-hidden="true" />
              {t('skills.starter.open')}
            </Button>
            <Button variant="primary" onClick={() => openSkillEditor()}>
              <Plus className="h-5 w-5" aria-hidden="true" />
              {t('skills.new')}
            </Button>
          </>
        }
      />

      {views.length === 0 ? (
        <EmptyState
          title={t('skills.empty.title')}
          hint={t('skills.empty.hint')}
          action={
            <div className="flex flex-wrap justify-center gap-2">
              <Button variant="primary" onClick={() => setStarterOpen(true)}>
                <Sparkles className="h-4 w-4" aria-hidden="true" />
                {t('skills.starter.open')}
              </Button>
              <Button onClick={() => fileInput.current?.click()}>
                <Upload className="h-4 w-4" aria-hidden="true" />
                {t('skills.import.action')}
              </Button>
            </div>
          }
        />
      ) : (
        <>
          <div className="mb-4 grid grid-cols-2 gap-2 md:grid-cols-[minmax(0,1fr)_13rem_auto_auto]">
            <div className="relative col-span-2 md:col-span-1">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted"
                aria-hidden="true"
              />
              <Input
                type="search"
                className="pl-9"
                placeholder={t('skills.search')}
                aria-label={t('skills.search')}
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
            </div>
            <Select
              aria-label={t('skills.form.category')}
              value={category}
              onChange={(event) => setCategory(event.target.value)}
            >
              <option value="">{t('skills.anyCategory')}</option>
              {categories.map((id) => (
                <option key={id} value={id}>
                  {categoryLabel(id, t)}
                </option>
              ))}
            </Select>
            <div
              className="flex rounded-[calc(var(--sys-radius)*0.7)] border border-line p-0.5"
              role="group"
              aria-label={t('quests.view.label')}
            >
              {(
                [
                  ['map', Network],
                  ['list', List],
                ] as const
              ).map(([id, Icon]) => (
                <button
                  key={id}
                  type="button"
                  aria-pressed={view === id}
                  title={t(`skills.view.${id}`)}
                  className={cn(
                    'inline-flex h-10 min-w-0 flex-1 items-center justify-center gap-1.5 rounded-[calc(var(--sys-radius)*0.5)] px-3 text-sm',
                    view === id ? 'bg-primary/15 text-primary' : 'text-muted hover:text-fg',
                  )}
                  onClick={() => setView(id)}
                >
                  <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span className="max-lg:sr-only">{t(`skills.view.${id}`)}</span>
                </button>
              ))}
            </div>
            <div className="flex gap-1">
              {visuals.has('heat') && (
                <Button
                  size="icon"
                  aria-pressed={heat}
                  className={cn(heat && 'border-warn text-warn')}
                  aria-label={t('skills.heat')}
                  title={t('skills.heat')}
                  onClick={() => {
                    setHeat((value) => !value);
                    setView('map');
                  }}
                >
                  <Flame className="h-4 w-4" aria-hidden="true" />
                </Button>
              )}
              <Button
                size="icon"
                aria-label={t('skills.export')}
                title={t('skills.export')}
                onClick={() => void actions.exportSkillTree()}
              >
                <Download className="h-4 w-4" aria-hidden="true" />
              </Button>
              <Button
                size="icon"
                aria-label={t('skills.import.action')}
                title={t('skills.import.action')}
                onClick={() => fileInput.current?.click()}
              >
                <Upload className="h-4 w-4" aria-hidden="true" />
              </Button>
            </div>
          </div>

          {visuals.has('branches') && (
            <ul
              className="mb-4 grid gap-2 sm:grid-cols-2 xl:grid-cols-4"
              data-testid="branch-summary"
              aria-label={t('skills.branches')}
            >
              {groupByCategory(views).map(([id, items]) => {
                const xp = items.reduce((sum, item) => sum + item.progress.totalXp, 0);
                const most = Math.max(
                  1,
                  ...groupByCategory(views).map(([, group]) =>
                    group.reduce((sum, item) => sum + item.progress.totalXp, 0),
                  ),
                );
                return (
                  <li key={id} className="sys-window p-3">
                    <p className="flex items-baseline justify-between gap-2">
                      <span className="min-w-0 truncate">{categoryLabel(id, t)}</span>
                      <span className="shrink-0 font-display font-semibold tabular-nums text-primary">
                        {t('skills.branchLevels', {
                          count: items.reduce((sum, item) => sum + item.progress.level, 0),
                        })}
                      </span>
                    </p>
                    <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-line/60">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-accent to-primary"
                        style={{ width: `${(xp / most) * 100}%` }}
                      />
                    </div>
                    <p className="mt-1 text-xs tabular-nums text-muted">{Math.round(xp)} XP</p>
                  </li>
                );
              })}
            </ul>
          )}

          {view === 'map' ? (
            <>
              <Suspense fallback={<Skeleton className="h-[68dvh] min-h-[420px]" />}>
                <SkillMap
                  views={views}
                  highlighted={highlighted}
                  heat={heat && visuals.has('heat')}
                />
              </Suspense>
              <p className="mt-2 text-sm text-muted">{t('skills.map.hint')}</p>
            </>
          ) : matching.length === 0 ? (
            <EmptyState title={t('quests.noMatches.title')} hint={t('quests.noMatches.hint')} />
          ) : (
            <div className="flex flex-col gap-5" data-testid="skill-list">
              {groupByCategory(matching).map(([id, items]) => (
                <section key={id}>
                  <h2 className="mb-2 flex items-baseline gap-2 text-base">
                    {categoryLabel(id, t)}
                    <span className="font-sans text-sm font-normal tabular-nums text-muted">
                      {items.length}
                    </span>
                  </h2>
                  <ul className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
                    {items.map((item) => (
                      <li key={item.skill.id}>
                        <button
                          type="button"
                          className="sys-window flex w-full items-center gap-3 p-3 text-left transition-colors hover:border-muted"
                          onClick={() => openSkillDetail(item.skill.id)}
                        >
                          <SkillRing view={item} />
                          <span className="min-w-0 flex-1">
                            <span className="block truncate font-medium">{item.skill.name}</span>
                            <span className="mt-1 flex flex-wrap items-center gap-1.5">
                              <Chip tone={STATE_TONES[item.state]}>
                                {t(`skills.state.${item.state}`)}
                              </Chip>
                              <span className="text-xs tabular-nums text-muted">
                                {item.progress.xpIntoLevel} / {item.progress.xpForNextLevel} XP
                              </span>
                            </span>
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                </section>
              ))}
            </div>
          )}
        </>
      )}

      {importError && (
        <p className="mt-3 text-sm text-danger" role="alert">
          {t('skills.import.invalid')}
        </p>
      )}
      <input
        ref={fileInput}
        type="file"
        accept="application/json,.json"
        className="sr-only"
        tabIndex={-1}
        aria-label={t('skills.import.action')}
        data-testid="skill-import-file"
        onChange={(event) => void onFile(event)}
      />
      <StarterDialog open={starterOpen} onClose={() => setStarterOpen(false)} />
    </>
  );
}
