import { describe, expect, it } from 'vitest';
import {
  BookFinishedError,
  bookXpAt,
  buildBookViews,
  buildNoteGraph,
  changeJournalPassphrase,
  createBook,
  createNote,
  createSkill,
  deleteBook,
  deleteJournalEntry,
  deleteNote,
  deriveSkillXp,
  disableJournalLock,
  enableJournalLock,
  exportSnapshot,
  extractLinks,
  folderPaths,
  getSettings,
  JOURNAL_XP,
  JournalLockedError,
  journalToMarkdown,
  logReading,
  noteToMarkdown,
  PLAYER_ID,
  readJournalEntry,
  saveJournalEntry,
  searchNotes,
  undoLastReading,
  unlockJournal,
  updateBook,
  updateNote,
  WeakPassphraseError,
  WrongPassphraseError,
  type BookInput,
  type NoteInput,
  type StorageAdapter,
} from '../src';
import { freshProfile, ledgerSum, T0 } from './helpers';

const ITERATIONS = 1000; // fast key derivation for tests
const TODAY = '2026-03-10';

function bookInput(overrides: Partial<BookInput> = {}): BookInput {
  return {
    title: 'The Official SAT Study Guide',
    author: 'College Board',
    kind: 'book',
    unit: 'pages',
    total: 300,
    url: '',
    notes: '',
    skillIds: [],
    goalId: null,
    xpReward: 600,
    ...overrides,
  };
}

function noteInput(overrides: Partial<NoteInput> = {}): NoteInput {
  return {
    title: 'Note',
    body: '',
    folder: '',
    tags: [],
    pinned: false,
    skillIds: [],
    ...overrides,
  };
}

async function totalXp(storage: StorageAdapter): Promise<number> {
  return (await storage.get('characters', PLAYER_ID))!.totalXp;
}

describe('library', () => {
  it('pays XP in proportion to progress and never more than the reward', async () => {
    const storage = await freshProfile();
    const book = await createBook(storage, bookInput(), T0);
    expect(book.status).toBe('planned');

    const first = await logReading(
      storage,
      { bookId: book.id, units: 30, minutes: 40, note: '' },
      T0,
    );
    expect(first.xp?.transaction.amount).toBe(60);
    expect(first.book.status).toBe('reading');
    expect(first.finished).toBe(false);

    // Asking for more than is left only counts what is left.
    const rest = await logReading(
      storage,
      { bookId: book.id, units: 5000, minutes: null, note: '' },
      T0,
    );
    expect(rest.session.units).toBe(270);
    expect(rest.finished).toBe(true);
    expect(await totalXp(storage)).toBe(600);

    await expect(
      logReading(storage, { bookId: book.id, units: 1, minutes: null, note: '' }, T0),
    ).rejects.toThrow(BookFinishedError);
    expect(await totalXp(storage)).toBe(600);
    expect((await ledgerSum(storage)).xp).toBe(600);

    const [view] = buildBookViews(
      await storage.getAll('books'),
      await storage.getAll('readingSessions'),
    );
    expect(view).toMatchObject({
      progress: 300,
      fraction: 1,
      finished: true,
      minutes: 40,
      lastDay: TODAY,
    });
  });

  it('rounds so that many small sessions still add up exactly', async () => {
    const storage = await freshProfile();
    const book = await createBook(
      storage,
      bookInput({ total: 7, xpReward: 100, unit: 'chapters' }),
      T0,
    );
    for (let chapter = 0; chapter < 7; chapter += 1) {
      await logReading(
        storage,
        { bookId: book.id, units: 1, minutes: null, note: '' },
        new Date(T0.getTime() + chapter * 1000),
      );
    }
    expect(await totalXp(storage)).toBe(100);
    expect(bookXpAt(book, 3)).toBe(43);
  });

  it('never pays twice when the reward or the length is edited halfway', async () => {
    const storage = await freshProfile();
    const book = await createBook(storage, bookInput({ total: 100, xpReward: 200 }), T0);
    await logReading(storage, { bookId: book.id, units: 50, minutes: null, note: '' }, T0);
    expect(await totalXp(storage)).toBe(100);
    // Halving the reward: half the book is now worth 50, which is already covered.
    await updateBook(storage, book.id, { xpReward: 100 }, T0);
    const next = await logReading(
      storage,
      { bookId: book.id, units: 10, minutes: null, note: '' },
      new Date(T0.getTime() + 1000),
    );
    expect(next.xp).toBeNull();
    expect(await totalXp(storage)).toBe(100);
  });

  it('gives the XP to the linked skills and takes it back on undo', async () => {
    const storage = await freshProfile();
    const skill = await createSkill(
      storage,
      {
        name: 'SAT Reading',
        description: '',
        category: 'education',
        parentId: null,
        prerequisiteIds: [],
        classId: null,
        position: { x: 0, y: 0 },
      },
      T0,
    );
    const book = await createBook(storage, bookInput({ skillIds: [skill.id, 'gone'] }), T0);
    await logReading(storage, { bookId: book.id, units: 30, minutes: null, note: '' }, T0);
    const later = new Date(T0.getTime() + 60_000);
    await logReading(storage, { bookId: book.id, units: 20, minutes: null, note: '' }, later);
    const skillXp = async () =>
      deriveSkillXp(await storage.getAll('xpTransactions'))[skill.id] ?? 0;
    expect(await skillXp()).toBe(100);

    const undone = await undoLastReading(storage, book.id, later);
    expect(undone?.session.units).toBe(20);
    expect(await totalXp(storage)).toBe(60);
    expect(await skillXp()).toBe(60);
    expect((await ledgerSum(storage)).xp).toBe(60);
    expect(await undoLastReading(storage, 'missing', later)).toBeNull();
  });

  it('rejects unsafe links and empty sessions; deleting keeps earned XP', async () => {
    const storage = await freshProfile();
    await expect(
      createBook(storage, bookInput({ url: 'javascript:alert(1)' }), T0),
    ).rejects.toThrow();
    const book = await createBook(storage, bookInput({ url: 'https://example.org/sat.pdf' }), T0);
    await expect(
      logReading(storage, { bookId: book.id, units: 0, minutes: null, note: '' }, T0),
    ).rejects.toThrow(RangeError);
    await logReading(storage, { bookId: book.id, units: 150, minutes: null, note: '' }, T0);
    await deleteBook(storage, book.id);
    expect(await storage.getAll('readingSessions')).toHaveLength(0);
    expect(await totalXp(storage)).toBe(300);
  });
});

describe('knowledge base', () => {
  it('finds links, backlinks and links to notes that do not exist yet', async () => {
    const storage = await freshProfile();
    const algebra = await createNote(
      storage,
      noteInput({ title: 'Algebra', folder: ' SAT // Math /' }),
      T0,
    );
    const index = await createNote(
      storage,
      noteInput({
        title: 'SAT plan',
        body: 'See [[algebra]], [[Algebra|the basics]] and [[Geometry]]. [[SAT plan]]',
      }),
      T0,
    );
    expect(algebra.folder).toBe('SAT/Math');
    expect(extractLinks(index.body)).toEqual(['algebra', 'Geometry', 'SAT plan']);

    const graph = buildNoteGraph(await storage.getAll('notes'));
    expect(graph.outgoing.get(index.id)).toEqual([algebra.id]); // no self-link, no duplicates
    expect(graph.backlinks.get(algebra.id)).toEqual([index.id]);
    expect(graph.missing.get(index.id)).toEqual(['Geometry']);
    expect(folderPaths(await storage.getAll('notes'))).toEqual(['SAT', 'SAT/Math']);
  });

  it('rewrites links in other notes when a note is renamed', async () => {
    const storage = await freshProfile();
    const algebra = await createNote(storage, noteInput({ title: 'Algebra' }), T0);
    const index = await createNote(
      storage,
      noteInput({ title: 'Plan', body: '[[Algebra]] and [[algebra|basics]], not [[Algebra II]]' }),
      T0,
    );
    await updateNote(storage, algebra.id, noteInput({ title: 'Linear algebra' }), T0);
    expect((await storage.get('notes', index.id))?.body).toBe(
      '[[Linear algebra]] and [[Linear algebra|basics]], not [[Algebra II]]',
    );
    await deleteNote(storage, algebra.id);
    const graph = buildNoteGraph(await storage.getAll('notes'));
    expect(graph.missing.get(index.id)).toEqual(['Linear algebra', 'Algebra II']);
  });

  it('searches titles, text, tags and folders; title matches come first', async () => {
    const storage = await freshProfile();
    await createNote(
      storage,
      noteInput({ title: 'Quadratic equations', body: 'discriminant', tags: ['math'] }),
      T0,
    );
    await createNote(storage, noteInput({ title: 'Essay', body: 'an equations metaphor' }), T0);
    await createNote(storage, noteInput({ title: 'Karate kata', folder: 'Sport' }), T0);
    const notes = await storage.getAll('notes');
    expect(searchNotes(notes, 'EQUATIONS').map((note) => note.title)).toEqual([
      'Quadratic equations',
      'Essay',
    ]);
    expect(searchNotes(notes, 'math discriminant').map((note) => note.title)).toEqual([
      'Quadratic equations',
    ]);
    expect(searchNotes(notes, 'sport')).toHaveLength(1);
    expect(searchNotes(notes, '   ')).toHaveLength(3);
    expect(noteToMarkdown(notes.find((note) => note.title === 'Quadratic equations')!)).toBe(
      '# Quadratic equations\n\ndiscriminant\n\nTags: #math\n',
    );
  });
});

describe('journal', () => {
  const text = {
    title: 'Mock test',
    body: 'Scored 1380. Reading is the weak spot.',
    tags: ['sat'],
  };

  it('rewards the first entry about today once and nothing else', async () => {
    const storage = await freshProfile();
    const first = await saveJournalEntry(storage, { id: null, date: TODAY, ...text }, null, T0);
    expect(first.xp?.transaction.amount).toBe(JOURNAL_XP);
    const second = await saveJournalEntry(storage, { id: null, date: TODAY, ...text }, null, T0);
    expect(second.xp).toBeNull();
    const old = await saveJournalEntry(
      storage,
      { id: null, date: '2026-03-01', ...text },
      null,
      T0,
    );
    expect(old.xp).toBeNull();
    const edited = await saveJournalEntry(
      storage,
      { id: first.entry.id, date: TODAY, ...text, body: 'Edited' },
      null,
      T0,
    );
    expect(edited.xp).toBeNull();
    expect(edited.entry.createdAt).toBe(first.entry.createdAt);
    await deleteJournalEntry(storage, first.entry.id);
    expect(await totalXp(storage)).toBe(JOURNAL_XP);
    await expect(
      saveJournalEntry(
        storage,
        { id: null, date: TODAY, title: ' ', body: '  ', tags: [] },
        null,
        T0,
      ),
    ).rejects.toThrow(RangeError);
  });

  it('encrypts every entry when locked and reads them back only with the passphrase', async () => {
    const storage = await freshProfile();
    const { entry } = await saveJournalEntry(storage, { id: null, date: TODAY, ...text }, null, T0);
    await expect(enableJournalLock(storage, '12345', T0, ITERATIONS)).rejects.toThrow(
      WeakPassphraseError,
    );
    const key = await enableJournalLock(storage, 'correct horse', T0, ITERATIONS);

    const stored = (await storage.get('journalEntries', entry.id))!;
    expect(stored).toMatchObject({ encrypted: true, title: '', tags: [] });
    expect(stored.body).not.toContain('1380');
    // Nothing readable reaches a backup either.
    expect(JSON.stringify(await exportSnapshot(storage, T0))).not.toContain(
      'Reading is the weak spot',
    );

    await expect(readJournalEntry(stored, null)).rejects.toThrow(JournalLockedError);
    expect(await readJournalEntry(stored, key)).toEqual(text);

    await expect(unlockJournal(storage, 'wrong horse')).rejects.toThrow(WrongPassphraseError);
    const again = await unlockJournal(storage, 'correct horse');
    expect(await readJournalEntry(stored, again)).toEqual(text);

    // New entries need the key and are stored encrypted.
    await expect(
      saveJournalEntry(storage, { id: null, date: '2026-03-09', ...text }, null, T0),
    ).rejects.toThrow(JournalLockedError);
    const added = await saveJournalEntry(
      storage,
      { id: null, date: '2026-03-09', ...text },
      key,
      T0,
    );
    expect(added.entry.encrypted).toBe(true);
    // The same text never produces the same ciphertext.
    expect(added.entry.body).not.toBe(stored.body);
  });

  it('changes the passphrase and removes the lock without losing a word', async () => {
    const storage = await freshProfile();
    const { entry } = await saveJournalEntry(storage, { id: null, date: TODAY, ...text }, null, T0);
    const key = await enableJournalLock(storage, 'first passphrase', T0, ITERATIONS);
    const next = await changeJournalPassphrase(storage, key, 'second passphrase', T0, ITERATIONS);
    await expect(unlockJournal(storage, 'first passphrase')).rejects.toThrow(WrongPassphraseError);
    expect(await readJournalEntry((await storage.get('journalEntries', entry.id))!, next)).toEqual(
      text,
    );

    await disableJournalLock(storage, next, T0);
    expect((await getSettings(storage)).journal.lock).toBeNull();
    expect(await storage.get('journalEntries', entry.id)).toMatchObject({
      encrypted: false,
      ...text,
    });
  });

  it('exports as Markdown, newest first', () => {
    const markdown = journalToMarkdown([
      { date: '2026-03-01', title: '', body: 'Old', tags: [] },
      { date: TODAY, ...text },
    ]);
    expect(markdown).toBe(
      `## ${TODAY} — Mock test\n\nScored 1380. Reading is the weak spot.\n\n#sat\n\n## 2026-03-01\n\nOld\n`,
    );
  });
});
