import {
  BOOK_KINDS,
  BOOK_UNITS,
  bookInputSchema,
  bookXpAt,
  type Book,
  type BookInput,
  type BookView,
} from '@system/core';
import {
  BookOpenCheck,
  ExternalLink,
  Pause,
  Pencil,
  Play,
  Plus,
  Trash2,
  Undo2,
  X,
} from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { useActions } from '@/data/actions';
import { useBookViews, useGoals, useSkills } from '@/data/queries';
import { ProgressBar } from '@/features/goals/GoalsPage';
import { Button } from '@/ui/Button';
import { cn } from '@/ui/cn';
import { Dialog } from '@/ui/Dialog';
import { Chip, Field, Input, Select, Textarea } from '@/ui/Field';
import { EmptyState, PageHeader } from '@/ui/Panel';

const FILTERS = ['all', 'reading', 'planned', 'finished'] as const;
type Filter = (typeof FILTERS)[number];

function blank(): BookInput {
  return {
    title: '',
    author: '',
    kind: 'book',
    unit: 'pages',
    total: 200,
    url: '',
    notes: '',
    skillIds: [],
    goalId: null,
    xpReward: 300,
  };
}

function BookDialog({ book, onClose }: { book: Book | null; onClose: () => void }) {
  const { t } = useTranslation();
  const actions = useActions();
  const skills = useSkills();
  const goals = useGoals().filter((goal) => goal.status !== 'archived');
  const [values, setValues] = useState(() => ({
    ...(book ?? blank()),
    total: String(book?.total ?? 200),
    xpReward: String(book?.xpReward ?? 300),
  }));
  const [errors, setErrors] = useState<
    Partial<Record<'title' | 'total' | 'url' | 'xpReward', string>>
  >({});
  const set = (patch: Partial<typeof values>): void => {
    setValues((current) => ({ ...current, ...patch }));
    setErrors({});
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const parsed = bookInputSchema.safeParse({
      title: values.title,
      author: values.author,
      kind: values.kind,
      unit: values.unit,
      total: Number.parseInt(values.total, 10),
      url: values.url,
      notes: values.notes,
      skillIds: values.skillIds,
      goalId: values.goalId,
      xpReward: Number.parseInt(values.xpReward, 10),
    });
    if (!parsed.success) {
      const fields = new Set(parsed.error.issues.map((issue) => issue.path[0]));
      return setErrors({
        ...(fields.has('title') ? { title: t('library.form.titleRequired') } : {}),
        ...(fields.has('total') ? { total: t('library.form.totalInvalid') } : {}),
        ...(fields.has('url') ? { url: t('library.form.urlInvalid') } : {}),
        ...(fields.has('xpReward') ? { xpReward: t('library.form.xpInvalid') } : {}),
      });
    }
    const saved = book
      ? await actions.updateBook(book.id, parsed.data)
      : await actions.createBook(parsed.data);
    if (saved) onClose();
  };

  return (
    <Dialog
      open
      onOpenChange={(open) => !open && onClose()}
      title={t(book ? 'library.editTitle' : 'library.new')}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button variant="primary" type="submit" form="book-form">
            {t(book ? 'common.save' : 'library.create')}
          </Button>
        </>
      }
    >
      <form
        id="book-form"
        onSubmit={(event) => void submit(event)}
        noValidate
        className="grid gap-4"
      >
        <Field label={t('library.form.title')} htmlFor="book-title" error={errors.title}>
          <Input
            id="book-title"
            autoFocus
            autoComplete="off"
            maxLength={160}
            value={values.title}
            onChange={(event) => set({ title: event.target.value })}
          />
        </Field>
        <Field label={t('library.form.author')} htmlFor="book-author">
          <Input
            id="book-author"
            autoComplete="off"
            maxLength={120}
            value={values.author}
            onChange={(event) => set({ author: event.target.value })}
          />
        </Field>
        <div className="grid grid-cols-2 gap-4">
          <Field label={t('library.form.kind')} htmlFor="book-kind">
            <Select
              id="book-kind"
              value={values.kind}
              onChange={(event) => set({ kind: event.target.value as Book['kind'] })}
            >
              {BOOK_KINDS.map((kind) => (
                <option key={kind} value={kind}>
                  {t(`library.kind.${kind}`)}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={t('library.form.unit')} htmlFor="book-unit">
            <Select
              id="book-unit"
              value={values.unit}
              onChange={(event) => set({ unit: event.target.value as Book['unit'] })}
            >
              {BOOK_UNITS.map((unit) => (
                <option key={unit} value={unit}>
                  {t(`library.unit.${unit}`)}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={t('library.form.total')} htmlFor="book-total" error={errors.total}>
            <Input
              id="book-total"
              type="number"
              inputMode="numeric"
              min={1}
              value={values.total}
              onChange={(event) => set({ total: event.target.value })}
            />
          </Field>
          <Field label={t('library.form.xp')} htmlFor="book-xp" error={errors.xpReward}>
            <Input
              id="book-xp"
              type="number"
              inputMode="numeric"
              min={0}
              max={3000}
              value={values.xpReward}
              onChange={(event) => set({ xpReward: event.target.value })}
            />
          </Field>
        </div>
        <p className="-mt-2 text-sm text-muted">{t('library.form.xpHint')}</p>
        <Field
          label={t('library.form.url')}
          htmlFor="book-url"
          hint={t('library.form.urlHint')}
          error={errors.url}
        >
          <Input
            id="book-url"
            type="url"
            inputMode="url"
            maxLength={500}
            placeholder="https://"
            value={values.url}
            onChange={(event) => set({ url: event.target.value })}
          />
        </Field>
        {goals.length > 0 && (
          <Field label={t('quests.form.goal')} htmlFor="book-goal">
            <Select
              id="book-goal"
              value={values.goalId ?? ''}
              onChange={(event) => set({ goalId: event.target.value || null })}
            >
              <option value="">{t('common.none')}</option>
              {goals.map((goal) => (
                <option key={goal.id} value={goal.id}>
                  {goal.title}
                </option>
              ))}
            </Select>
          </Field>
        )}
        {skills.length > 0 && (
          <Field label={t('quests.form.skills')} htmlFor="book-skills">
            {values.skillIds.length > 0 && (
              <ul className="flex flex-wrap gap-1.5">
                {values.skillIds.map((id) => {
                  const skill = skills.find((item) => item.id === id);
                  if (!skill) return null;
                  return (
                    <li
                      key={id}
                      className="inline-flex items-center gap-1 rounded-full border border-accent/50 py-0.5 pl-3 pr-1 text-sm"
                    >
                      {skill.name}
                      <button
                        type="button"
                        className="inline-flex h-7 w-7 items-center justify-center rounded-full text-muted hover:text-fg"
                        aria-label={t('quests.form.removeSkill', { name: skill.name })}
                        onClick={() =>
                          set({ skillIds: values.skillIds.filter((item) => item !== id) })
                        }
                      >
                        <X className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
            <Select
              id="book-skills"
              value=""
              disabled={values.skillIds.length >= 8}
              onChange={(event) => {
                if (event.target.value) set({ skillIds: [...values.skillIds, event.target.value] });
              }}
            >
              <option value="">{t('quests.form.addSkill')}</option>
              {skills
                .filter((skill) => !values.skillIds.includes(skill.id))
                .sort((a, b) => a.name.localeCompare(b.name))
                .map((skill) => (
                  <option key={skill.id} value={skill.id}>
                    {skill.name}
                  </option>
                ))}
            </Select>
          </Field>
        )}
        <Field label={t('quests.form.notes')} htmlFor="book-notes">
          <Textarea
            id="book-notes"
            rows={2}
            maxLength={5000}
            value={values.notes}
            onChange={(event) => set({ notes: event.target.value })}
          />
        </Field>
      </form>
    </Dialog>
  );
}

function ReadingDialog({ view, onClose }: { view: BookView; onClose: () => void }) {
  const { t } = useTranslation();
  const actions = useActions();
  const { book } = view;
  const left = book.total - view.progress;
  const [units, setUnits] = useState('');
  const [minutes, setMinutes] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState(false);
  const count = Number.parseInt(units, 10);
  const preview =
    count >= 1 ? bookXpAt(book, view.progress + count) - bookXpAt(book, view.progress) : 0;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!(count >= 1)) return setError(true);
    const spent = Number.parseInt(minutes, 10);
    const done = await actions.logReading(book, {
      units: count,
      minutes: spent >= 0 && spent <= 1440 ? spent : null,
      note,
    });
    if (done) onClose();
  };

  return (
    <Dialog
      open
      onOpenChange={(open) => !open && onClose()}
      title={t('library.log.title')}
      description={book.title}
      size="sm"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button variant="primary" type="submit" form="reading-form">
            {t('library.log.action')}
          </Button>
        </>
      }
    >
      <form
        id="reading-form"
        onSubmit={(event) => void submit(event)}
        noValidate
        className="grid gap-4"
      >
        <Field
          label={t(`library.log.units.${book.unit}`)}
          htmlFor="reading-units"
          hint={t('library.log.left', { count: left })}
          error={error ? t('library.log.unitsInvalid') : undefined}
        >
          <Input
            id="reading-units"
            type="number"
            inputMode="numeric"
            autoFocus
            min={1}
            max={left}
            value={units}
            onChange={(event) => {
              setUnits(event.target.value);
              setError(false);
            }}
          />
        </Field>
        <Field label={t('library.log.minutes')} htmlFor="reading-minutes">
          <Input
            id="reading-minutes"
            type="number"
            inputMode="numeric"
            min={0}
            max={1440}
            value={minutes}
            onChange={(event) => setMinutes(event.target.value)}
          />
        </Field>
        <Field label={t('library.log.note')} htmlFor="reading-note">
          <Input
            id="reading-note"
            maxLength={500}
            value={note}
            onChange={(event) => setNote(event.target.value)}
          />
        </Field>
        <p className="text-sm tabular-nums text-muted" data-testid="reading-preview">
          {t('library.log.preview', { xp: Math.max(0, preview) })}
        </p>
      </form>
    </Dialog>
  );
}

function BookCard({
  view,
  onEdit,
  onLog,
  onDelete,
}: {
  view: BookView;
  onEdit: () => void;
  onLog: () => void;
  onDelete: () => void;
}) {
  const { t } = useTranslation();
  const actions = useActions();
  const { book } = view;
  const icon =
    'inline-flex h-9 w-9 items-center justify-center rounded-lg text-muted hover:bg-fg/5 hover:text-fg';
  const href = /^https?:\/\//i.test(book.url) ? book.url : null;

  return (
    <article
      className="sys-window flex h-full flex-col gap-3 p-4"
      data-testid="book-card"
      data-finished={view.finished}
    >
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <h2 className="break-words font-sans text-base font-medium">{book.title}</h2>
          {book.author && <p className="break-words text-sm text-muted">{book.author}</p>}
        </div>
        <div className="flex shrink-0">
          <button
            type="button"
            className={icon}
            aria-label={t('library.edit', { title: book.title })}
            onClick={onEdit}
          >
            <Pencil className="h-4 w-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            className={cn(icon, 'hover:bg-danger/10 hover:text-danger')}
            aria-label={t('library.delete', { title: book.title })}
            onClick={onDelete}
          >
            <Trash2 className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        <Chip>{t(`library.kind.${book.kind}`)}</Chip>
        <Chip tone={view.finished ? 'success' : book.status === 'reading' ? 'primary' : 'neutral'}>
          {t(view.finished ? 'library.status.finished' : `library.status.${book.status}`)}
        </Chip>
        <Chip tone="primary" className="font-display font-semibold tabular-nums">
          {bookXpAt(book, view.progress)} / {book.xpReward} XP
        </Chip>
      </div>
      <div className="mt-auto flex flex-col gap-1.5">
        <ProgressBar fraction={view.fraction} label={t('library.progress')} />
        <p className="text-sm tabular-nums text-muted" data-testid="book-progress">
          {t(`library.progressOf.${book.unit}`, { done: view.progress, total: book.total })}
          {view.minutes > 0 && ` · ${t('library.minutesSpent', { count: view.minutes })}`}
        </p>
      </div>
      <div className="flex flex-wrap gap-1">
        {!view.finished && (
          <Button size="sm" variant="primary" onClick={onLog}>
            <BookOpenCheck className="h-4 w-4" aria-hidden="true" />
            {t('library.log.open')}
          </Button>
        )}
        {view.sessions.length > 0 && (
          <Button size="sm" variant="ghost" onClick={() => void actions.undoReading(book)}>
            <Undo2 className="h-4 w-4" aria-hidden="true" />
            {t('library.log.undo')}
          </Button>
        )}
        {!view.finished && book.status !== 'planned' && (
          <Button
            size="sm"
            variant="ghost"
            onClick={() =>
              void actions.updateBook(book.id, {
                status: book.status === 'paused' ? 'reading' : 'paused',
              })
            }
          >
            {book.status === 'paused' ? (
              <Play className="h-4 w-4" aria-hidden="true" />
            ) : (
              <Pause className="h-4 w-4" aria-hidden="true" />
            )}
            {t(book.status === 'paused' ? 'goals.resume' : 'goals.pause')}
          </Button>
        )}
        {href && (
          <a
            href={href}
            target="_blank"
            rel="noreferrer noopener"
            className="inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-sm text-muted hover:bg-fg/5 hover:text-fg"
          >
            <ExternalLink className="h-4 w-4" aria-hidden="true" />
            {t('library.open')}
          </a>
        )}
      </div>
    </article>
  );
}

export function LibraryPage() {
  const { t } = useTranslation();
  const views = useBookViews();
  const actions = useActions();
  const [filter, setFilter] = useState<Filter>('all');
  const [editing, setEditing] = useState<{ book: Book | null } | null>(null);
  const [logging, setLogging] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<Book | null>(null);

  const shown = views.filter((view) =>
    filter === 'all'
      ? true
      : filter === 'finished'
        ? view.finished
        : !view.finished &&
          (filter === 'planned' ? view.book.status === 'planned' : view.book.status !== 'planned'),
  );
  const loggingView = views.find((view) => view.book.id === logging);

  return (
    <>
      <PageHeader
        title={t('nav.library')}
        lead={t('library.lead')}
        actions={
          <Button variant="primary" onClick={() => setEditing({ book: null })}>
            <Plus className="h-5 w-5" aria-hidden="true" />
            {t('library.new')}
          </Button>
        }
      />
      {views.length === 0 ? (
        <EmptyState title={t('library.empty.title')} hint={t('library.empty.hint')} />
      ) : (
        <>
          <div
            className="mb-4 flex w-fit max-w-full overflow-x-auto rounded-[calc(var(--sys-radius)*0.7)] border border-line p-0.5"
            role="group"
            aria-label={t('library.filter')}
          >
            {FILTERS.map((id) => (
              <button
                key={id}
                type="button"
                aria-pressed={filter === id}
                className={cn(
                  'h-10 shrink-0 rounded-[calc(var(--sys-radius)*0.5)] px-3 text-sm',
                  filter === id ? 'bg-primary/15 text-primary' : 'text-muted hover:text-fg',
                )}
                onClick={() => setFilter(id)}
              >
                {t(`library.filters.${id}`)}
              </button>
            ))}
          </div>
          {shown.length === 0 ? (
            <p className="text-muted">{t('library.filterEmpty')}</p>
          ) : (
            <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3" data-testid="book-list">
              {shown.map((view) => (
                <li key={view.book.id}>
                  <BookCard
                    view={view}
                    onEdit={() => setEditing({ book: view.book })}
                    onLog={() => setLogging(view.book.id)}
                    onDelete={() => setDeleting(view.book)}
                  />
                </li>
              ))}
            </ul>
          )}
        </>
      )}

      {editing && (
        <BookDialog
          key={editing.book?.id ?? 'new'}
          book={editing.book}
          onClose={() => setEditing(null)}
        />
      )}
      {loggingView && (
        <ReadingDialog
          key={loggingView.book.id}
          view={loggingView}
          onClose={() => setLogging(null)}
        />
      )}
      <Dialog
        open={deleting !== null}
        onOpenChange={(open) => !open && setDeleting(null)}
        title={t('library.deleteConfirm.title')}
        description={t('library.deleteConfirm.body')}
        size="sm"
        footer={
          <>
            <Button variant="ghost" onClick={() => setDeleting(null)}>
              {t('common.cancel')}
            </Button>
            <Button
              variant="danger"
              onClick={() => {
                if (deleting) void actions.deleteBook(deleting);
                setDeleting(null);
              }}
            >
              {t('common.delete')}
            </Button>
          </>
        }
      >
        <p className="break-words font-medium">{deleting?.title}</p>
      </Dialog>
    </>
  );
}
