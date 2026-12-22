import {
  dayKey,
  itemColumn,
  newId,
  PRIORITIES,
  PROJECT_COLUMNS,
  PROJECT_ITEM_KINDS,
  projectProgress,
  repoSlug,
  type CheckItem,
  type Language,
  type Project,
  type ProjectItem,
  type ProjectItemInput,
} from '@system/core';
import {
  ArrowLeft,
  ArrowRight,
  Bug,
  ExternalLink,
  Pencil,
  Plus,
  RefreshCw,
  Rocket,
  ScrollText,
  Trash2,
  X,
} from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate, useParams } from 'react-router';
import { useActions } from '@/data/actions';
import { formatDay } from '@/data/format';
import {
  useActiveCompletions,
  useProjectItems,
  useProjects,
  useQuests,
  useSettings,
} from '@/data/queries';
import { useUi } from '@/data/ui-store';
import { useNow } from '@/data/use-now';
import { ProgressBar } from '@/features/goals/GoalsPage';
import { QuestCard } from '@/features/quests/QuestCard';
import { Button } from '@/ui/Button';
import { cn } from '@/ui/cn';
import { Dialog } from '@/ui/Dialog';
import { Chip, Field, Input, Select, Textarea } from '@/ui/Field';
import { EmptyState, Panel, PanelTitle } from '@/ui/Panel';
import { STATUS_TONE } from './ProjectsPage';

const TABS = ['board', 'roadmap', 'release', 'quests', 'notes'] as const;
type Tab = (typeof TABS)[number];
const KIND_TONE = { feature: 'primary', bug: 'danger', task: 'neutral' } as const;

/** A list of tickable lines with add and remove — milestones and the release checklist. */
function Checklist({
  items,
  addLabel,
  placeholder,
  testId,
  onChange,
}: {
  items: CheckItem[];
  addLabel: string;
  placeholder: string;
  testId: string;
  onChange: (next: CheckItem[]) => void;
}) {
  const { t } = useTranslation();
  const [draft, setDraft] = useState('');
  const add = (event: FormEvent) => {
    event.preventDefault();
    const title = draft.trim();
    if (!title) return;
    onChange([...items, { id: newId(), title, done: false }]);
    setDraft('');
  };
  return (
    <div className="flex flex-col gap-3" data-testid={testId}>
      {items.length > 0 && (
        <ul className="flex flex-col">
          {items.map((item) => (
            <li key={item.id} className="flex min-h-11 items-center gap-3">
              <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-3">
                <input
                  type="checkbox"
                  className="h-5 w-5 shrink-0 accent-[var(--sys-primary)]"
                  checked={item.done}
                  onChange={() =>
                    onChange(
                      items.map((other) =>
                        other.id === item.id ? { ...other, done: !other.done } : other,
                      ),
                    )
                  }
                />
                <span className={cn('min-w-0 break-words', item.done && 'text-muted line-through')}>
                  {item.title}
                </span>
              </label>
              <button
                type="button"
                className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-muted hover:bg-danger/10 hover:text-danger"
                aria-label={t('projects.removeLine', { title: item.title })}
                onClick={() => onChange(items.filter((other) => other.id !== item.id))}
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      )}
      <form onSubmit={add} className="flex gap-2">
        <Input
          aria-label={addLabel}
          placeholder={placeholder}
          maxLength={160}
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
        />
        <Button type="submit" disabled={!draft.trim()}>
          <Plus className="h-4 w-4" aria-hidden="true" />
          {t('common.add')}
        </Button>
      </form>
    </div>
  );
}

function ItemDialog({
  projectId,
  item,
  open,
  onClose,
}: {
  projectId: string;
  item: ProjectItem | null;
  open: boolean;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const actions = useActions();
  const [values, setValues] = useState<Omit<ProjectItemInput, 'projectId'>>(() => ({
    kind: item?.kind ?? 'feature',
    title: item?.title ?? '',
    description: item?.description ?? '',
    column: item?.column ?? 'todo',
    priority: item?.priority ?? 'medium',
    version: item?.version ?? '',
  }));
  const [error, setError] = useState(false);
  const set = (patch: Partial<typeof values>): void =>
    setValues((current) => ({ ...current, ...patch }));

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!values.title.trim()) return setError(true);
    const saved = item
      ? await actions.updateProjectItem(item.id, values)
      : await actions.createProjectItem({ ...values, projectId });
    if (saved) onClose();
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => !next && onClose()}
      title={t(item ? 'projects.item.editTitle' : 'projects.item.new')}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button variant="primary" type="submit" form="item-form">
            {t(item ? 'common.save' : 'common.add')}
          </Button>
        </>
      }
    >
      <form
        id="item-form"
        onSubmit={(event) => void submit(event)}
        noValidate
        className="grid gap-4"
      >
        <Field
          label={t('projects.item.title')}
          htmlFor="item-title"
          error={error ? t('projects.item.titleRequired') : undefined}
        >
          <Input
            id="item-title"
            autoFocus
            autoComplete="off"
            maxLength={160}
            value={values.title}
            onChange={(event) => {
              set({ title: event.target.value });
              setError(false);
            }}
          />
        </Field>
        <div className="grid grid-cols-2 gap-4">
          <Field label={t('projects.item.kind')} htmlFor="item-kind">
            <Select
              id="item-kind"
              value={values.kind}
              onChange={(event) => set({ kind: event.target.value as ProjectItem['kind'] })}
            >
              {PROJECT_ITEM_KINDS.map((kind) => (
                <option key={kind} value={kind}>
                  {t(`projects.kind.${kind}`)}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={t('quests.form.priority')} htmlFor="item-priority">
            <Select
              id="item-priority"
              value={values.priority}
              onChange={(event) => set({ priority: event.target.value as ProjectItem['priority'] })}
            >
              {PRIORITIES.map((priority) => (
                <option key={priority} value={priority}>
                  {t(`quests.priority.${priority}`)}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={t('projects.item.column')} htmlFor="item-column">
            <Select
              id="item-column"
              value={values.column}
              onChange={(event) => set({ column: event.target.value as ProjectItem['column'] })}
            >
              {PROJECT_COLUMNS.map((column) => (
                <option key={column} value={column}>
                  {t(`projects.column.${column}`)}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={t('projects.item.version')} htmlFor="item-version">
            <Input
              id="item-version"
              maxLength={40}
              placeholder="0.2.0"
              value={values.version}
              onChange={(event) => set({ version: event.target.value })}
            />
          </Field>
        </div>
        <Field label={t('projects.form.description')} htmlFor="item-description">
          <Textarea
            id="item-description"
            rows={3}
            maxLength={4000}
            value={values.description}
            onChange={(event) => set({ description: event.target.value })}
          />
        </Field>
      </form>
    </Dialog>
  );
}

function Board({ project }: { project: Project }) {
  const { t } = useTranslation();
  const actions = useActions();
  const quests = useQuests();
  const items = useProjectItems().filter((item) => item.projectId === project.id);
  const openQuestEditor = useUi((state) => state.openQuestEditor);
  const [filter, setFilter] = useState<'all' | ProjectItem['kind']>('all');
  const [dialog, setDialog] = useState<{ item: ProjectItem | null } | null>(null);
  const icon =
    'inline-flex h-9 w-9 items-center justify-center rounded-lg text-muted hover:bg-fg/5 hover:text-fg disabled:opacity-30';
  const shown = items.filter((item) => filter === 'all' || item.kind === filter);

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <div
          className="flex rounded-[calc(var(--sys-radius)*0.7)] border border-line p-0.5"
          role="group"
          aria-label={t('projects.filter')}
        >
          {(['all', ...PROJECT_ITEM_KINDS] as const).map((kind) => (
            <button
              key={kind}
              type="button"
              aria-pressed={filter === kind}
              className={cn(
                'h-10 rounded-[calc(var(--sys-radius)*0.5)] px-3 text-sm',
                filter === kind ? 'bg-primary/15 text-primary' : 'text-muted hover:text-fg',
              )}
              onClick={() => setFilter(kind)}
            >
              {t(kind === 'all' ? 'projects.kind.all' : `projects.kindPlural.${kind}`)}
            </button>
          ))}
        </div>
        <Button className="ml-auto" variant="primary" onClick={() => setDialog({ item: null })}>
          <Plus className="h-5 w-5" aria-hidden="true" />
          {t('projects.item.new')}
        </Button>
      </div>

      {items.length === 0 ? (
        <EmptyState title={t('projects.board.emptyTitle')} hint={t('projects.board.emptyHint')} />
      ) : (
        <div
          className="grid items-start gap-3 md:grid-cols-2 xl:grid-cols-4"
          data-testid="project-board"
        >
          {PROJECT_COLUMNS.map((column, index) => {
            const cards = shown.filter((item) => itemColumn(item, quests) === column);
            return (
              <section key={column} className="sys-window min-w-0 p-3" data-column={column}>
                <h3 className="mb-2 flex items-center justify-between text-sm text-muted">
                  {t(`projects.column.${column}`)}
                  <span className="tabular-nums">{cards.length}</span>
                </h3>
                <ul className="flex flex-col gap-2">
                  {cards.map((item) => {
                    const quest = quests.find((candidate) => candidate.id === item.questId);
                    const locked = quest?.status === 'completed';
                    return (
                      <li
                        key={item.id}
                        className="rounded-lg border border-line bg-deep/40 p-2.5"
                        data-testid="board-item"
                      >
                        <p className="break-words text-sm font-medium">{item.title}</p>
                        <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                          <Chip tone={KIND_TONE[item.kind]}>
                            {item.kind === 'bug' && <Bug className="h-3 w-3" aria-hidden="true" />}
                            {t(`projects.kind.${item.kind}`)}
                          </Chip>
                          {item.priority !== 'medium' && (
                            <Chip>{t(`quests.priority.${item.priority}`)}</Chip>
                          )}
                          {item.version && <Chip>{item.version}</Chip>}
                          {quest && <Chip tone="accent">{t('projects.item.hasQuest')}</Chip>}
                        </div>
                        <div className="mt-1 flex items-center">
                          <button
                            type="button"
                            className={icon}
                            disabled={index === 0 || locked}
                            aria-label={t('projects.item.moveLeft', { title: item.title })}
                            onClick={() =>
                              void actions.updateProjectItem(item.id, {
                                column: PROJECT_COLUMNS[index - 1]!,
                              })
                            }
                          >
                            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            className={icon}
                            disabled={index === PROJECT_COLUMNS.length - 1}
                            aria-label={t('projects.item.moveRight', { title: item.title })}
                            onClick={() =>
                              void actions.updateProjectItem(item.id, {
                                column: PROJECT_COLUMNS[index + 1]!,
                              })
                            }
                          >
                            <ArrowRight className="h-4 w-4" aria-hidden="true" />
                          </button>
                          {!quest && column !== 'done' && (
                            <button
                              type="button"
                              className={icon}
                              aria-label={t('projects.item.toQuest', { title: item.title })}
                              title={t('projects.item.toQuestShort')}
                              onClick={() =>
                                openQuestEditor(undefined, {
                                  projectId: project.id,
                                  projectItemId: item.id,
                                  title: item.title,
                                  skillIds: project.skillIds,
                                  ...(project.goalId ? { goalId: project.goalId } : {}),
                                })
                              }
                            >
                              <ScrollText className="h-4 w-4" aria-hidden="true" />
                            </button>
                          )}
                          <button
                            type="button"
                            className={cn(icon, 'ml-auto')}
                            aria-label={t('projects.item.edit', { title: item.title })}
                            onClick={() => setDialog({ item })}
                          >
                            <Pencil className="h-4 w-4" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            className={cn(icon, 'hover:bg-danger/10 hover:text-danger')}
                            aria-label={t('projects.item.delete', { title: item.title })}
                            onClick={() => void actions.deleteProjectItem(item)}
                          >
                            <Trash2 className="h-4 w-4" aria-hidden="true" />
                          </button>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </section>
            );
          })}
        </div>
      )}
      {dialog && (
        <ItemDialog
          key={dialog.item?.id ?? 'new'}
          projectId={project.id}
          item={dialog.item}
          open
          onClose={() => setDialog(null)}
        />
      )}
    </div>
  );
}

function Release({ project }: { project: Project }) {
  const { t, i18n } = useTranslation();
  const language = i18n.language as Language;
  const actions = useActions();
  const settings = useSettings();
  const [version, setVersion] = useState(project.version);
  const [notes, setNotes] = useState('');
  const ready =
    project.releaseChecklist.length === 0 || project.releaseChecklist.every((item) => item.done);

  const release = async (event: FormEvent) => {
    event.preventDefault();
    if (!version.trim()) return;
    const done = await actions.releaseProject(project, {
      version: version.trim(),
      date: dayKey(new Date(), settings.timeZone),
      notes,
    });
    if (done) setNotes('');
  };

  return (
    <div className="grid items-start gap-4 lg:grid-cols-2">
      <Panel className="p-5">
        <PanelTitle>{t('projects.release.checklist')}</PanelTitle>
        <Checklist
          testId="release-checklist"
          items={project.releaseChecklist}
          addLabel={t('projects.release.addLine')}
          placeholder={t('projects.release.linePlaceholder')}
          onChange={(releaseChecklist) =>
            void actions.updateProject(project.id, { releaseChecklist })
          }
        />
        <form
          onSubmit={(event) => void release(event)}
          className="mt-5 grid gap-3 border-t border-line pt-4"
        >
          <Field label={t('projects.release.version')} htmlFor="release-version">
            <Input
              id="release-version"
              maxLength={40}
              placeholder="0.1.0"
              value={version}
              onChange={(event) => setVersion(event.target.value)}
            />
          </Field>
          <Field label={t('projects.release.notes')} htmlFor="release-notes">
            <Textarea
              id="release-notes"
              rows={2}
              maxLength={2000}
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
            />
          </Field>
          {!ready && <p className="text-sm text-muted">{t('projects.release.notReady')}</p>}
          <div>
            <Button variant="primary" type="submit" disabled={!ready || !version.trim()}>
              <Rocket className="h-4 w-4" aria-hidden="true" />
              {t('projects.release.action')}
            </Button>
          </div>
          <p className="text-sm text-muted">{t('projects.release.hint')}</p>
        </form>
      </Panel>
      <Panel className="p-5">
        <PanelTitle>{t('projects.release.history')}</PanelTitle>
        {project.releases.length === 0 ? (
          <p className="text-sm text-muted">{t('projects.release.historyEmpty')}</p>
        ) : (
          <ul className="flex flex-col divide-y divide-line/60" data-testid="release-history">
            {project.releases.map((release) => (
              <li key={release.id} className="py-2">
                <p className="flex items-baseline gap-3">
                  <span className="font-display font-semibold">{release.version}</span>
                  <span className="text-sm text-muted">
                    {formatDay(`${release.date}T12:00:00Z`, language, 'UTC')}
                  </span>
                </p>
                {release.notes && (
                  <p className="mt-1 whitespace-pre-wrap break-words text-sm">{release.notes}</p>
                )}
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </div>
  );
}

function Notes({ project }: { project: Project }) {
  const { t } = useTranslation();
  const actions = useActions();
  const [text, setText] = useState(project.notes);
  const dirty = text !== project.notes;
  return (
    <Panel className="p-5">
      <label htmlFor="project-notes" className="mb-2 block text-sm text-muted">
        {t('projects.notes.label')}
      </label>
      <Textarea
        id="project-notes"
        rows={14}
        maxLength={20000}
        value={text}
        onChange={(event) => setText(event.target.value)}
      />
      <div className="mt-3 flex items-center gap-3">
        <Button
          variant="primary"
          disabled={!dirty}
          onClick={() => void actions.updateProject(project.id, { notes: text })}
        >
          {t('common.save')}
        </Button>
        {dirty && <span className="text-sm text-warn">{t('projects.notes.unsaved')}</span>}
      </div>
    </Panel>
  );
}

function Repo({ project }: { project: Project }) {
  const { t, i18n } = useTranslation();
  const language = i18n.language as Language;
  const actions = useActions();
  const settings = useSettings();
  const [busy, setBusy] = useState(false);
  const slug = repoSlug(project.repoUrl);
  if (!slug) return null;
  const info = project.repoInfo;
  return (
    <Panel className="p-4" data-testid="repo-panel">
      <div className="flex flex-wrap items-center gap-3">
        <a
          href={project.repoUrl}
          target="_blank"
          rel="noreferrer noopener"
          className="inline-flex min-w-0 items-center gap-1.5 break-all text-primary underline-offset-4 hover:underline"
        >
          {slug}
          <ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        </a>
        <Button
          size="sm"
          className="ml-auto"
          disabled={busy}
          onClick={() => {
            setBusy(true);
            void actions.refreshRepo(project).finally(() => setBusy(false));
          }}
        >
          <RefreshCw className={cn('h-4 w-4', busy && 'animate-spin')} aria-hidden="true" />
          {t('projects.repo.refresh')}
        </Button>
      </div>
      {info ? (
        <dl className="mt-3 grid grid-cols-2 gap-3 text-sm sm:grid-cols-4" data-testid="repo-info">
          <div>
            <dt className="text-muted">{t('projects.repo.issues')}</dt>
            <dd className="font-display text-lg tabular-nums">{info.openIssues}</dd>
          </div>
          <div>
            <dt className="text-muted">{t('projects.repo.stars')}</dt>
            <dd className="font-display text-lg tabular-nums">{info.stars}</dd>
          </div>
          <div>
            <dt className="text-muted">{t('projects.repo.pushed')}</dt>
            <dd>{info.pushedAt ? formatDay(info.pushedAt, language, settings.timeZone) : '—'}</dd>
          </div>
          <div>
            <dt className="text-muted">{t('projects.repo.checked')}</dt>
            <dd>{formatDay(info.fetchedAt, language, settings.timeZone)}</dd>
          </div>
          {info.description && (
            <p className="col-span-full break-words text-muted">{info.description}</p>
          )}
        </dl>
      ) : (
        <p className="mt-2 text-sm text-muted">{t('projects.repo.hint')}</p>
      )}
    </Panel>
  );
}

export function ProjectPage() {
  const { t } = useTranslation();
  const { id } = useParams();
  const navigate = useNavigate();
  const actions = useActions();
  const project = useProjects().find((item) => item.id === id);
  const items = useProjectItems();
  const quests = useQuests();
  const now = useNow();
  const activeCompletions = useActiveCompletions(now);
  const openProjectEditor = useUi((state) => state.openProjectEditor);
  const openQuestEditor = useUi((state) => state.openQuestEditor);
  const [tab, setTab] = useState<Tab>('board');
  const [confirmDelete, setConfirmDelete] = useState(false);

  if (!project) {
    return (
      <EmptyState
        title={t('projects.missing')}
        action={
          <Link to="/projects" className="text-primary underline-offset-4 hover:underline">
            {t('projects.back')}
          </Link>
        }
      />
    );
  }

  const progress = projectProgress(project, items, quests);
  const linked = quests.filter((quest) => quest.projectId === project.id);

  return (
    <div className="flex flex-col gap-4">
      <Link
        to="/projects"
        className="inline-flex items-center gap-1.5 self-start text-sm text-muted hover:text-fg"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        {t('projects.back')}
      </Link>

      <Panel marked className="p-5">
        <div className="flex flex-wrap items-start gap-3">
          <div className="min-w-0 flex-1">
            <h1 className="break-words text-2xl sm:text-[1.75rem]">{project.name}</h1>
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              <Chip tone={STATUS_TONE[project.status]}>
                {t(`projects.status.${project.status}`)}
              </Chip>
              {project.version && <Chip>{project.version}</Chip>}
              {progress.openBugs > 0 && (
                <Chip tone="danger">{t('projects.openBugs', { count: progress.openBugs })}</Chip>
              )}
            </div>
          </div>
          <div className="flex gap-1">
            <Button size="sm" onClick={() => openProjectEditor(project.id)}>
              <Pencil className="h-4 w-4" aria-hidden="true" />
              {t('projects.edit')}
            </Button>
            <Button size="sm" variant="danger" onClick={() => setConfirmDelete(true)}>
              <Trash2 className="h-4 w-4" aria-hidden="true" />
              <span className="max-sm:sr-only">{t('common.delete')}</span>
            </Button>
          </div>
        </div>
        {project.description && (
          <p className="mt-3 max-w-[70ch] whitespace-pre-wrap break-words text-muted">
            {project.description}
          </p>
        )}
        <div className="mt-4 flex flex-col gap-1.5">
          <ProgressBar fraction={progress.fraction} label={t('projects.progress')} />
          <p className="text-sm tabular-nums text-muted" data-testid="project-progress">
            {t('projects.doneOf', { done: progress.done, total: progress.total })}
          </p>
        </div>
      </Panel>

      <Repo project={project} />

      <div
        className="flex overflow-x-auto rounded-[calc(var(--sys-radius)*0.7)] border border-line p-0.5"
        role="tablist"
        aria-label={t('projects.tabs')}
      >
        {TABS.map((item) => (
          <button
            key={item}
            type="button"
            role="tab"
            aria-selected={tab === item}
            className={cn(
              'h-10 shrink-0 rounded-[calc(var(--sys-radius)*0.5)] px-3 text-sm',
              tab === item ? 'bg-primary/15 text-primary' : 'text-muted hover:text-fg',
            )}
            onClick={() => setTab(item)}
          >
            {t(`projects.tab.${item}`)}
          </button>
        ))}
      </div>

      {tab === 'board' && <Board project={project} />}
      {tab === 'roadmap' && (
        <Panel className="p-5">
          <PanelTitle>{t('projects.roadmap.title')}</PanelTitle>
          <Checklist
            testId="milestones"
            items={project.milestones}
            addLabel={t('projects.roadmap.add')}
            placeholder={t('projects.roadmap.placeholder')}
            onChange={(milestones) => void actions.updateProject(project.id, { milestones })}
          />
        </Panel>
      )}
      {tab === 'release' && <Release project={project} />}
      {tab === 'quests' && (
        <Panel className="p-5">
          <PanelTitle
            aside={
              <Button
                size="sm"
                variant="primary"
                onClick={() =>
                  openQuestEditor(undefined, {
                    projectId: project.id,
                    skillIds: project.skillIds,
                    ...(project.goalId ? { goalId: project.goalId } : {}),
                  })
                }
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                {t('projects.questFor')}
              </Button>
            }
          >
            {t('projects.tab.quests')}
          </PanelTitle>
          {linked.length === 0 ? (
            <p className="text-sm text-muted">{t('projects.questsEmpty')}</p>
          ) : (
            <ul className="flex flex-col gap-2" data-testid="project-quests">
              {linked.map((quest) => (
                <li key={quest.id}>
                  <QuestCard
                    quest={quest}
                    completion={activeCompletions.get(quest.id)}
                    now={now}
                    compact
                  />
                </li>
              ))}
            </ul>
          )}
        </Panel>
      )}
      {tab === 'notes' && <Notes key={project.id} project={project} />}

      <Dialog
        open={confirmDelete}
        onOpenChange={setConfirmDelete}
        title={t('projects.deleteConfirm.title')}
        description={t('projects.deleteConfirm.body')}
        size="sm"
        footer={
          <>
            <Button variant="ghost" onClick={() => setConfirmDelete(false)}>
              {t('common.cancel')}
            </Button>
            <Button
              variant="danger"
              onClick={() => {
                setConfirmDelete(false);
                void actions.deleteProject(project).then((done) => done && navigate('/projects'));
              }}
            >
              {t('common.delete')}
            </Button>
          </>
        }
      >
        <p className="break-words font-medium">{project.name}</p>
      </Dialog>
    </div>
  );
}
