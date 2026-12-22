import {
  buildNoteGraph,
  folderPaths,
  noteInputSchema,
  noteToMarkdown,
  searchNotes,
  type Language,
  type Note,
  type NoteInput,
} from '@system/core';
import { ArrowLeft, Download, Pencil, Pin, PinOff, Plus, Search, Trash2, X } from 'lucide-react';
import { lazy, Suspense, useMemo, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { downloadText, useActions } from '@/data/actions';
import { formatDateTime } from '@/data/format';
import { useNotes, useSettings, useSkills } from '@/data/queries';
import { Button } from '@/ui/Button';
import { cn } from '@/ui/cn';
import { Dialog } from '@/ui/Dialog';
import { Chip, Field, Input, Select, Textarea } from '@/ui/Field';
import { Markdown } from '@/ui/Markdown';
import { EmptyState, PageHeader, Panel, Skeleton } from '@/ui/Panel';

const NoteGraph = lazy(() => import('./NoteGraph'));

function NoteForm({
  note,
  presetTitle,
  folders,
  onDone,
  onCancel,
}: {
  note: Note | undefined;
  presetTitle: string;
  folders: string[];
  onDone: (saved: Note) => void;
  onCancel: () => void;
}) {
  const { t } = useTranslation();
  const actions = useActions();
  const skills = useSkills();
  const [title, setTitle] = useState(note?.title ?? presetTitle);
  const [folder, setFolder] = useState(note?.folder ?? '');
  const [tags, setTags] = useState(note?.tags.join(', ') ?? '');
  const [body, setBody] = useState(note?.body ?? '');
  const [skillIds, setSkillIds] = useState<string[]>(note?.skillIds ?? []);
  const [error, setError] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const input: NoteInput = {
      title,
      body,
      folder,
      tags: [
        ...new Set(
          tags
            .split(',')
            .map((tag) => tag.trim().replace(/^#/, ''))
            .filter(Boolean),
        ),
      ].slice(0, 12),
      pinned: note?.pinned ?? false,
      skillIds,
    };
    if (!noteInputSchema.safeParse(input).success) return setError(true);
    const saved = note ? await actions.updateNote(note.id, input) : await actions.createNote(input);
    if (saved) onDone(saved);
  };

  return (
    <form
      onSubmit={(event) => void submit(event)}
      noValidate
      className="grid gap-4"
      data-testid="note-form"
    >
      <Field
        label={t('knowledge.form.title')}
        htmlFor="note-title"
        error={error ? t('knowledge.form.invalid') : undefined}
      >
        <Input
          id="note-title"
          autoFocus
          autoComplete="off"
          maxLength={160}
          value={title}
          onChange={(event) => {
            setTitle(event.target.value);
            setError(false);
          }}
        />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field
          label={t('knowledge.form.folder')}
          htmlFor="note-folder"
          hint={t('knowledge.form.folderHint')}
        >
          <Input
            id="note-folder"
            list="note-folders"
            autoComplete="off"
            maxLength={120}
            value={folder}
            onChange={(event) => setFolder(event.target.value)}
          />
          <datalist id="note-folders">
            {folders.map((path) => (
              <option key={path} value={path} />
            ))}
          </datalist>
        </Field>
        <Field label={t('quests.form.tags')} htmlFor="note-tags">
          <Input
            id="note-tags"
            autoComplete="off"
            value={tags}
            onChange={(event) => setTags(event.target.value)}
          />
        </Field>
      </div>
      <Field
        label={t('knowledge.form.body')}
        htmlFor="note-body"
        hint={t('knowledge.form.bodyHint')}
      >
        <Textarea
          id="note-body"
          rows={14}
          maxLength={100_000}
          className="font-mono text-sm"
          value={body}
          onChange={(event) => setBody(event.target.value)}
        />
      </Field>
      {skills.length > 0 && (
        <Field
          label={t('quests.form.skills')}
          htmlFor="note-skills"
          hint={t('knowledge.form.skillsHint')}
        >
          {skillIds.length > 0 && (
            <ul className="flex flex-wrap gap-1.5">
              {skillIds.map((id) => {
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
                        setSkillIds((current) => current.filter((item) => item !== id))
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
            id="note-skills"
            value=""
            disabled={skillIds.length >= 8}
            onChange={(event) => {
              if (event.target.value) setSkillIds((current) => [...current, event.target.value]);
            }}
          >
            <option value="">{t('quests.form.addSkill')}</option>
            {skills
              .filter((skill) => !skillIds.includes(skill.id))
              .sort((a, b) => a.name.localeCompare(b.name))
              .map((skill) => (
                <option key={skill.id} value={skill.id}>
                  {skill.name}
                </option>
              ))}
          </Select>
        </Field>
      )}
      <div className="flex gap-2">
        <Button variant="primary" type="submit">
          {t(note ? 'common.save' : 'knowledge.create')}
        </Button>
        <Button variant="ghost" onClick={onCancel}>
          {t('common.cancel')}
        </Button>
      </div>
    </form>
  );
}

export function KnowledgePage() {
  const { t, i18n } = useTranslation();
  const language = i18n.language as Language;
  const settings = useSettings();
  const notes = useNotes();
  const skills = useSkills();
  const actions = useActions();
  const [query, setQuery] = useState('');
  const [folder, setFolder] = useState('');
  const [mode, setMode] = useState<'notes' | 'graph'>('notes');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [editing, setEditing] = useState<{ id: string | null; title: string } | null>(null);
  const [deleting, setDeleting] = useState<Note | null>(null);

  const graph = useMemo(() => buildNoteGraph(notes), [notes]);
  const folders = useMemo(() => folderPaths(notes), [notes]);
  const shown = useMemo(
    () =>
      searchNotes(notes, query).filter(
        (note) => folder === '' || note.folder === folder || note.folder.startsWith(`${folder}/`),
      ),
    [notes, query, folder],
  );
  const selected = notes.find((note) => note.id === selectedId);
  const byTitle = useMemo(
    () => new Map(notes.map((note) => [note.title.trim().toLocaleLowerCase(), note])),
    [notes],
  );
  const openTitle = (title: string): void => {
    const target = byTitle.get(title.trim().toLocaleLowerCase());
    if (target) {
      setSelectedId(target.id);
      setEditing(null);
    } else {
      setEditing({ id: null, title });
    }
  };
  const detailOpen = editing !== null || selected !== undefined;

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title={t('nav.knowledge')}
        lead={t('knowledge.lead')}
        actions={
          <>
            <div
              className="flex rounded-[calc(var(--sys-radius)*0.7)] border border-line p-0.5"
              role="group"
              aria-label={t('knowledge.modeLabel')}
            >
              {(['notes', 'graph'] as const).map((id) => (
                <button
                  key={id}
                  type="button"
                  aria-pressed={mode === id}
                  className={cn(
                    'h-10 rounded-[calc(var(--sys-radius)*0.5)] px-3 text-sm',
                    mode === id ? 'bg-primary/15 text-primary' : 'text-muted hover:text-fg',
                  )}
                  onClick={() => setMode(id)}
                >
                  {t(`knowledge.mode.${id}`)}
                </button>
              ))}
            </div>
            <Button
              variant="primary"
              onClick={() => {
                setMode('notes');
                setEditing({ id: null, title: '' });
              }}
            >
              <Plus className="h-5 w-5" aria-hidden="true" />
              {t('knowledge.new')}
            </Button>
          </>
        }
      />

      {notes.length === 0 && !editing ? (
        <EmptyState title={t('knowledge.empty.title')} hint={t('knowledge.empty.hint')} />
      ) : mode === 'graph' ? (
        <Panel className="overflow-hidden">
          <Suspense fallback={<Skeleton className="h-80" />}>
            <NoteGraph
              notes={notes}
              onOpen={(id) => {
                setSelectedId(id);
                setEditing(null);
                setMode('notes');
              }}
            />
          </Suspense>
        </Panel>
      ) : (
        <div className="grid items-start gap-4 lg:grid-cols-[20rem_minmax(0,1fr)]">
          <Panel className={cn('p-3', detailOpen && 'max-lg:hidden')}>
            <div className="relative">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted"
                aria-hidden="true"
              />
              <Input
                type="search"
                className="pl-9"
                aria-label={t('knowledge.search')}
                placeholder={t('knowledge.search')}
                value={query}
                onChange={(event) => setQuery(event.target.value)}
              />
            </div>
            {folders.length > 0 && (
              <Select
                className="mt-2"
                aria-label={t('knowledge.folder')}
                value={folder}
                onChange={(event) => setFolder(event.target.value)}
              >
                <option value="">{t('knowledge.allFolders')}</option>
                {folders.map((path) => (
                  <option key={path} value={path}>
                    {path}
                  </option>
                ))}
              </Select>
            )}
            {shown.length === 0 ? (
              <p className="p-3 text-sm text-muted">{t('knowledge.nothingFound')}</p>
            ) : (
              <ul className="mt-2 flex flex-col" data-testid="note-list">
                {shown.map((note) => (
                  <li key={note.id}>
                    <button
                      type="button"
                      aria-current={note.id === selectedId ? 'true' : undefined}
                      className={cn(
                        'flex min-h-11 w-full flex-col rounded-lg px-3 py-1.5 text-left hover:bg-fg/5',
                        note.id === selectedId && 'bg-primary/10',
                      )}
                      onClick={() => {
                        setSelectedId(note.id);
                        setEditing(null);
                      }}
                    >
                      <span className="flex items-center gap-1.5 break-words">
                        {note.pinned && (
                          <Pin className="h-3.5 w-3.5 shrink-0 text-accent" aria-hidden="true" />
                        )}
                        {note.title}
                      </span>
                      {note.folder && (
                        <span className="break-words text-xs text-muted">{note.folder}</span>
                      )}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </Panel>

          <Panel className={cn('min-w-0 p-5', !detailOpen && 'max-lg:hidden')}>
            {detailOpen && (
              <button
                type="button"
                className="mb-3 inline-flex items-center gap-1.5 text-sm text-muted hover:text-fg lg:hidden"
                onClick={() => {
                  setEditing(null);
                  setSelectedId(null);
                }}
              >
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                {t('knowledge.back')}
              </button>
            )}
            {editing ? (
              <NoteForm
                key={editing.id ?? `new-${editing.title}`}
                note={notes.find((note) => note.id === editing.id)}
                presetTitle={editing.title}
                folders={folders}
                onDone={(saved) => {
                  setEditing(null);
                  setSelectedId(saved.id);
                }}
                onCancel={() => setEditing(null)}
              />
            ) : selected ? (
              <article data-testid="note-view">
                <div className="flex flex-wrap items-start gap-2">
                  <h2 className="min-w-0 flex-1 break-words text-xl">{selected.title}</h2>
                  <div className="flex">
                    <Button
                      size="sm"
                      onClick={() => setEditing({ id: selected.id, title: selected.title })}
                    >
                      <Pencil className="h-4 w-4" aria-hidden="true" />
                      {t('knowledge.edit')}
                    </Button>
                    <Button
                      size="icon"
                      variant="ghost"
                      aria-label={t(selected.pinned ? 'knowledge.unpin' : 'knowledge.pin')}
                      title={t(selected.pinned ? 'knowledge.unpin' : 'knowledge.pin')}
                      onClick={() =>
                        void actions.updateNote(selected.id, {
                          title: selected.title,
                          body: selected.body,
                          folder: selected.folder,
                          tags: selected.tags,
                          skillIds: selected.skillIds,
                          pinned: !selected.pinned,
                        })
                      }
                    >
                      {selected.pinned ? (
                        <PinOff className="h-4 w-4" aria-hidden="true" />
                      ) : (
                        <Pin className="h-4 w-4" aria-hidden="true" />
                      )}
                    </Button>
                    <Button
                      size="icon"
                      variant="ghost"
                      aria-label={t('knowledge.export')}
                      title={t('knowledge.export')}
                      onClick={() =>
                        downloadText(
                          `${selected.title.replace(/[^\p{L}\p{N} _.-]+/gu, '').trim() || 'note'}.md`,
                          noteToMarkdown(selected),
                          'text/markdown',
                        )
                      }
                    >
                      <Download className="h-4 w-4" aria-hidden="true" />
                    </Button>
                    <Button
                      size="icon"
                      variant="ghost"
                      aria-label={t('knowledge.delete')}
                      title={t('knowledge.delete')}
                      onClick={() => setDeleting(selected)}
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </Button>
                  </div>
                </div>
                <p className="mt-1 flex flex-wrap items-center gap-1.5 text-sm text-muted">
                  {selected.folder && <Chip>{selected.folder}</Chip>}
                  {selected.tags.map((tag) => (
                    <Chip key={tag}>#{tag}</Chip>
                  ))}
                  {selected.skillIds.map((id) => {
                    const skill = skills.find((item) => item.id === id);
                    return skill ? (
                      <Chip key={id} tone="accent">
                        {skill.name}
                      </Chip>
                    ) : null;
                  })}
                  <span>{formatDateTime(selected.updatedAt, language, settings.timeZone)}</span>
                </p>
                {selected.body.trim() ? (
                  <Markdown
                    className="mt-4 max-w-[75ch]"
                    text={selected.body}
                    onWikiLink={openTitle}
                    hasNote={(title) => byTitle.has(title.toLocaleLowerCase())}
                  />
                ) : (
                  <p className="mt-4 text-muted">{t('knowledge.emptyBody')}</p>
                )}

                {(graph.backlinks.get(selected.id)?.length ?? 0) > 0 && (
                  <section className="mt-6 border-t border-line pt-4" data-testid="backlinks">
                    <h3 className="mb-2 font-sans text-sm font-medium text-muted">
                      {t('knowledge.backlinks')}
                    </h3>
                    <ul className="flex flex-wrap gap-2">
                      {graph.backlinks.get(selected.id)?.map((id) => {
                        const from = notes.find((note) => note.id === id);
                        return from ? (
                          <li key={id}>
                            <Button size="sm" onClick={() => setSelectedId(id)}>
                              {from.title}
                            </Button>
                          </li>
                        ) : null;
                      })}
                    </ul>
                  </section>
                )}
                {(graph.missing.get(selected.id)?.length ?? 0) > 0 && (
                  <section className="mt-4" data-testid="missing-links">
                    <h3 className="mb-2 font-sans text-sm font-medium text-muted">
                      {t('knowledge.missing')}
                    </h3>
                    <ul className="flex flex-wrap gap-2">
                      {graph.missing.get(selected.id)?.map((title) => (
                        <li key={title}>
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => setEditing({ id: null, title })}
                          >
                            <Plus className="h-4 w-4" aria-hidden="true" />
                            {title}
                          </Button>
                        </li>
                      ))}
                    </ul>
                  </section>
                )}
              </article>
            ) : (
              <p className="text-muted">{t('knowledge.pick')}</p>
            )}
          </Panel>
        </div>
      )}

      <Dialog
        open={deleting !== null}
        onOpenChange={(open) => !open && setDeleting(null)}
        title={t('knowledge.deleteConfirm.title')}
        description={t('knowledge.deleteConfirm.body')}
        size="sm"
        footer={
          <>
            <Button variant="ghost" onClick={() => setDeleting(null)}>
              {t('common.cancel')}
            </Button>
            <Button
              variant="danger"
              onClick={() => {
                if (deleting) void actions.deleteNote(deleting);
                setDeleting(null);
                setSelectedId(null);
              }}
            >
              {t('common.delete')}
            </Button>
          </>
        }
      >
        <p className="break-words font-medium">{deleting?.title}</p>
      </Dialog>
    </div>
  );
}
