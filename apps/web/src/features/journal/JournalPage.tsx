import {
  dayKey,
  JOURNAL_MIN_PASSPHRASE,
  journalToMarkdown,
  readJournalEntry,
  type JournalEntry,
  type JournalText,
  type Language,
} from '@system/core';
import { useQuery } from '@tanstack/react-query';
import {
  Download,
  KeyRound,
  Lock,
  LockOpen,
  Pencil,
  Plus,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { downloadText, useActions } from '@/data/actions';
import { useJournalKey } from '@/data/journal-store';
import { useJournalEntries, useSettings } from '@/data/queries';
import { useNow } from '@/data/use-now';
import { formatLongDay } from '@/features/calendar/calendar-view';
import { Button } from '@/ui/Button';
import { Dialog } from '@/ui/Dialog';
import { Chip, Field, Input, Textarea } from '@/ui/Field';
import { EmptyState, PageHeader, Panel, PanelTitle } from '@/ui/Panel';

type Plain = JournalText & { id: string; date: string };

/** Asks for a new passphrase twice. Used to set the lock and to change it. */
function PassphraseDialog({
  title,
  onSubmit,
  onClose,
}: {
  title: string;
  onSubmit: (passphrase: string) => Promise<boolean>;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const [first, setFirst] = useState('');
  const [second, setSecond] = useState('');
  const [understood, setUnderstood] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (first.length < JOURNAL_MIN_PASSPHRASE) {
      return setError(t('journal.lock.tooShort', { count: JOURNAL_MIN_PASSPHRASE }));
    }
    if (first !== second) return setError(t('journal.lock.mismatch'));
    setBusy(true);
    const done = await onSubmit(first);
    setBusy(false);
    if (done) onClose();
  };

  return (
    <Dialog
      open
      onOpenChange={(open) => !open && onClose()}
      title={title}
      description={t('journal.lock.body')}
      size="sm"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button
            variant="primary"
            type="submit"
            form="passphrase-form"
            disabled={!understood || busy}
          >
            {t('journal.lock.confirm')}
          </Button>
        </>
      }
    >
      <form
        id="passphrase-form"
        onSubmit={(event) => void submit(event)}
        noValidate
        className="grid gap-4"
      >
        <Field
          label={t('journal.lock.passphrase')}
          htmlFor="journal-pass"
          error={error ?? undefined}
        >
          <Input
            id="journal-pass"
            type="password"
            autoComplete="new-password"
            autoFocus
            value={first}
            onChange={(event) => {
              setFirst(event.target.value);
              setError(null);
            }}
          />
        </Field>
        <Field label={t('journal.lock.repeat')} htmlFor="journal-pass-repeat">
          <Input
            id="journal-pass-repeat"
            type="password"
            autoComplete="new-password"
            value={second}
            onChange={(event) => {
              setSecond(event.target.value);
              setError(null);
            }}
          />
        </Field>
        <label className="flex cursor-pointer items-start gap-3 text-sm">
          <input
            type="checkbox"
            className="mt-0.5 h-5 w-5 shrink-0 accent-[var(--sys-primary)]"
            checked={understood}
            onChange={(event) => setUnderstood(event.target.checked)}
          />
          <span>{t('journal.lock.warning')}</span>
        </label>
      </form>
    </Dialog>
  );
}

function EntryForm({
  entry,
  today,
  onDone,
  onCancel,
}: {
  entry: Plain | null;
  today: string;
  onDone: () => void;
  onCancel: () => void;
}) {
  const { t } = useTranslation();
  const actions = useActions();
  const cryptoKey = useJournalKey((state) => state.cryptoKey);
  const [date, setDate] = useState(entry?.date ?? today);
  const [title, setTitle] = useState(entry?.title ?? '');
  const [body, setBody] = useState(entry?.body ?? '');
  const [tags, setTags] = useState(entry?.tags.join(', ') ?? '');
  const [error, setError] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!body.trim() && !title.trim()) return setError(true);
    const saved = await actions.saveJournalEntry(
      {
        id: entry?.id ?? null,
        date,
        title,
        body,
        tags: tags
          .split(',')
          .map((tag) => tag.trim().replace(/^#/, ''))
          .filter(Boolean),
      },
      cryptoKey,
    );
    if (saved) onDone();
  };

  return (
    <form
      onSubmit={(event) => void submit(event)}
      noValidate
      className="grid gap-4"
      data-testid="journal-form"
    >
      <div className="grid gap-4 sm:grid-cols-[12rem_minmax(0,1fr)]">
        <Field label={t('journal.form.date')} htmlFor="journal-date">
          <Input
            id="journal-date"
            type="date"
            max={today}
            value={date}
            onChange={(event) => setDate(event.target.value)}
          />
        </Field>
        <Field label={t('journal.form.title')} htmlFor="journal-title">
          <Input
            id="journal-title"
            autoComplete="off"
            maxLength={160}
            value={title}
            onChange={(event) => setTitle(event.target.value)}
          />
        </Field>
      </div>
      <Field
        label={t('journal.form.body')}
        htmlFor="journal-body"
        error={error ? t('journal.form.empty') : undefined}
      >
        <Textarea
          id="journal-body"
          rows={8}
          maxLength={200_000}
          autoFocus
          value={body}
          onChange={(event) => {
            setBody(event.target.value);
            setError(false);
          }}
        />
      </Field>
      <Field label={t('quests.form.tags')} htmlFor="journal-tags">
        <Input
          id="journal-tags"
          autoComplete="off"
          value={tags}
          onChange={(event) => setTags(event.target.value)}
        />
      </Field>
      <div className="flex gap-2">
        <Button variant="primary" type="submit">
          {t('journal.form.save')}
        </Button>
        <Button variant="ghost" onClick={onCancel}>
          {t('common.cancel')}
        </Button>
      </div>
    </form>
  );
}

export function JournalPage() {
  const { t, i18n } = useTranslation();
  const language = i18n.language as Language;
  const settings = useSettings();
  const entries = useJournalEntries();
  const actions = useActions();
  const { cryptoKey, setKey } = useJournalKey();
  const today = dayKey(useNow(), settings.timeZone);
  const locked = settings.journal.lock !== null;
  const readable = !locked || cryptoKey !== null;

  const [passphrase, setPassphrase] = useState('');
  const [wrong, setWrong] = useState(false);
  const [editing, setEditing] = useState<{ entry: Plain | null } | null>(null);
  const [deleting, setDeleting] = useState<Plain | null>(null);
  const [dialog, setDialog] = useState<'set' | 'change' | null>(null);
  const [query, setQuery] = useState('');

  // Decrypted view of the entries. Lives in memory only and is rebuilt after every change.
  const plain = useQuery({
    queryKey: ['journal-plain', entries.map((entry) => `${entry.id}:${entry.updatedAt}`), readable],
    enabled: readable,
    queryFn: async (): Promise<Plain[]> =>
      Promise.all(
        entries.map(async (entry: JournalEntry) => ({
          id: entry.id,
          date: entry.date,
          ...(await readJournalEntry(entry, cryptoKey)),
        })),
      ),
    gcTime: 0,
  }).data;

  const unlock = async (event: FormEvent) => {
    event.preventDefault();
    const key = await actions.unlockJournal(passphrase);
    setPassphrase('');
    if (key) {
      setKey(key);
      setWrong(false);
    } else {
      setWrong(true);
    }
  };

  const shown = (plain ?? []).filter((entry) => {
    const needle = query.trim().toLocaleLowerCase();
    return (
      needle === '' ||
      `${entry.title}\n${entry.body}\n${entry.tags.join(' ')}`.toLocaleLowerCase().includes(needle)
    );
  });

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title={t('nav.journal')}
        lead={t('journal.lead')}
        actions={
          readable ? (
            <Button variant="primary" onClick={() => setEditing({ entry: null })}>
              <Plus className="h-5 w-5" aria-hidden="true" />
              {t('journal.new')}
            </Button>
          ) : undefined
        }
      />

      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="flex min-w-0 flex-col gap-4">
          {!readable ? (
            <Panel marked className="p-5" data-testid="journal-locked">
              <p className="flex items-center gap-2 font-display text-lg">
                <Lock className="h-5 w-5 text-accent" aria-hidden="true" />
                {t('journal.locked.title')}
              </p>
              <p className="mt-1 text-muted">
                {t('journal.locked.body', { count: entries.length })}
              </p>
              <form
                onSubmit={(event) => void unlock(event)}
                className="mt-4 flex max-w-md flex-wrap items-end gap-2"
              >
                <Field
                  className="min-w-48 flex-1"
                  label={t('journal.lock.passphrase')}
                  htmlFor="journal-unlock"
                  error={wrong ? t('journal.locked.wrong') : undefined}
                >
                  <Input
                    id="journal-unlock"
                    type="password"
                    autoComplete="current-password"
                    value={passphrase}
                    onChange={(event) => {
                      setPassphrase(event.target.value);
                      setWrong(false);
                    }}
                  />
                </Field>
                <Button variant="primary" type="submit" disabled={!passphrase}>
                  <LockOpen className="h-4 w-4" aria-hidden="true" />
                  {t('journal.locked.open')}
                </Button>
              </form>
            </Panel>
          ) : (
            <>
              {editing && (
                <Panel marked className="p-5">
                  <EntryForm
                    key={editing.entry?.id ?? 'new'}
                    entry={editing.entry}
                    today={today}
                    onDone={() => setEditing(null)}
                    onCancel={() => setEditing(null)}
                  />
                </Panel>
              )}
              {entries.length === 0 && !editing ? (
                <EmptyState title={t('journal.empty.title')} hint={t('journal.empty.hint')} />
              ) : (
                <>
                  {entries.length > 3 && (
                    <Input
                      type="search"
                      aria-label={t('journal.search')}
                      placeholder={t('journal.search')}
                      value={query}
                      onChange={(event) => setQuery(event.target.value)}
                    />
                  )}
                  <ul className="flex flex-col gap-3" data-testid="journal-list">
                    {shown.map((entry) => (
                      <li key={entry.id}>
                        <article className="sys-window p-4" data-testid="journal-entry">
                          <div className="flex flex-wrap items-start gap-2">
                            <div className="min-w-0 flex-1">
                              <p className="text-sm text-muted first-letter:uppercase">
                                {formatLongDay(entry.date, language)}
                              </p>
                              {entry.title && (
                                <h2 className="break-words font-sans text-base font-medium">
                                  {entry.title}
                                </h2>
                              )}
                            </div>
                            <div className="flex">
                              <Button
                                size="icon"
                                variant="ghost"
                                aria-label={t('journal.edit')}
                                onClick={() => setEditing({ entry })}
                              >
                                <Pencil className="h-4 w-4" aria-hidden="true" />
                              </Button>
                              <Button
                                size="icon"
                                variant="ghost"
                                aria-label={t('journal.delete')}
                                onClick={() => setDeleting(entry)}
                              >
                                <Trash2 className="h-4 w-4" aria-hidden="true" />
                              </Button>
                            </div>
                          </div>
                          <p className="mt-2 max-w-[75ch] whitespace-pre-wrap break-words leading-relaxed">
                            {entry.body}
                          </p>
                          {entry.tags.length > 0 && (
                            <p className="mt-2 flex flex-wrap gap-1.5">
                              {entry.tags.map((tag) => (
                                <Chip key={tag}>#{tag}</Chip>
                              ))}
                            </p>
                          )}
                        </article>
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </>
          )}
        </div>

        <Panel className="p-4" data-testid="journal-privacy">
          <PanelTitle>{t('journal.privacy.title')}</PanelTitle>
          <ul className="flex flex-col gap-2 text-sm">
            {(['local', 'ai', 'backup'] as const).map((id) => (
              <li key={id} className="flex items-start gap-2">
                <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-success" aria-hidden="true" />
                {t(`journal.privacy.${id}`)}
              </li>
            ))}
          </ul>
          <p className="mt-4 flex items-center gap-2 text-sm" data-testid="journal-lock-state">
            {locked ? (
              <Lock className="h-4 w-4 text-accent" aria-hidden="true" />
            ) : (
              <LockOpen className="h-4 w-4 text-muted" aria-hidden="true" />
            )}
            {t(locked ? 'journal.lock.on' : 'journal.lock.off')}
          </p>
          <div className="mt-3 flex flex-col items-start gap-2">
            {!locked && (
              <Button size="sm" onClick={() => setDialog('set')}>
                <KeyRound className="h-4 w-4" aria-hidden="true" />
                {t('journal.lock.set')}
              </Button>
            )}
            {locked && cryptoKey && (
              <>
                <Button
                  size="sm"
                  onClick={() => {
                    setKey(null);
                    setEditing(null);
                  }}
                >
                  <Lock className="h-4 w-4" aria-hidden="true" />
                  {t('journal.lock.close')}
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setDialog('change')}>
                  {t('journal.lock.change')}
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() =>
                    void actions
                      .unlockAndRemoveJournalLock(cryptoKey)
                      .then((done) => done && setKey(null))
                  }
                >
                  {t('journal.lock.remove')}
                </Button>
              </>
            )}
            {readable && (plain?.length ?? 0) > 0 && (
              <Button
                size="sm"
                variant="ghost"
                onClick={() =>
                  downloadText('system-journal.md', journalToMarkdown(plain ?? []), 'text/markdown')
                }
              >
                <Download className="h-4 w-4" aria-hidden="true" />
                {t('journal.export')}
              </Button>
            )}
          </div>
        </Panel>
      </div>

      {dialog && (
        <PassphraseDialog
          title={t(dialog === 'set' ? 'journal.lock.set' : 'journal.lock.change')}
          onClose={() => setDialog(null)}
          onSubmit={async (value) => {
            const key =
              dialog === 'set'
                ? await actions.lockJournal(value)
                : cryptoKey
                  ? await actions.changeJournalPassphrase(cryptoKey, value)
                  : null;
            if (key) setKey(key);
            return key !== null;
          }}
        />
      )}
      <Dialog
        open={deleting !== null}
        onOpenChange={(open) => !open && setDeleting(null)}
        title={t('journal.deleteConfirm.title')}
        description={t('journal.deleteConfirm.body')}
        size="sm"
        footer={
          <>
            <Button variant="ghost" onClick={() => setDeleting(null)}>
              {t('common.cancel')}
            </Button>
            <Button
              variant="danger"
              onClick={() => {
                if (deleting) void actions.deleteJournalEntry(deleting.id);
                setDeleting(null);
              }}
            >
              {t('common.delete')}
            </Button>
          </>
        }
      >
        <p className="break-words font-medium">{deleting?.title || deleting?.date}</p>
      </Dialog>
    </div>
  );
}
