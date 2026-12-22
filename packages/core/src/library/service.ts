/**
 * Library: books, courses, articles and videos with real progress. The XP of a material
 * is paid out in proportion to what was actually read or watched — logging a session is
 * the only way to earn it, and the total can never exceed the material's reward.
 */
import {
  bookInputSchema,
  bookSchema,
  readingSessionSchema,
  type Book,
  type BookInput,
  type BookStatus,
  type ReadingSession,
} from '../model';
import type { StorageAdapter } from '../ports';
import { awardXp, reverseXp, type XpChange } from '../progression/ledger';
import { getSettings } from '../settings';
import { dayKey, newId } from '../time';

export class BookNotFoundError extends Error {
  constructor(id: string) {
    super(`Book ${id} not found`);
    this.name = 'BookNotFoundError';
  }
}

/** Thrown when a session is logged for a material that is already finished. */
export class BookFinishedError extends Error {
  constructor() {
    super('This material is already finished');
    this.name = 'BookFinishedError';
  }
}

export async function createBook(
  storage: StorageAdapter,
  input: BookInput,
  now: Date,
): Promise<Book> {
  const iso = now.toISOString();
  const book = bookSchema.parse({
    ...bookInputSchema.parse(input),
    id: newId(),
    status: 'planned',
    createdAt: iso,
    updatedAt: iso,
  });
  await storage.put('books', book);
  return book;
}

export async function updateBook(
  storage: StorageAdapter,
  id: string,
  patch: Partial<BookInput> & { status?: BookStatus },
  now: Date,
): Promise<Book> {
  return storage.transaction(async (tx) => {
    const current = await tx.get('books', id);
    if (!current) throw new BookNotFoundError(id);
    const next = bookSchema.parse({ ...current, ...patch, id, updatedAt: now.toISOString() });
    await tx.put('books', next);
    return next;
  });
}

/** Deletes a material and its sessions. XP already earned stays. */
export async function deleteBook(storage: StorageAdapter, id: string): Promise<void> {
  await storage.transaction(async (tx) => {
    for (const session of await tx.findBy('readingSessions', 'bookId', id)) {
      await tx.delete('readingSessions', session.id);
    }
    await tx.delete('books', id);
  });
}

/** XP earned in total once `progress` units of the material are done. */
export function bookXpAt(book: Pick<Book, 'total' | 'xpReward'>, progress: number): number {
  const done = Math.max(0, Math.min(book.total, progress));
  return Math.round((book.xpReward * done) / book.total);
}

export interface BookView {
  book: Book;
  sessions: ReadingSession[];
  progress: number;
  fraction: number;
  finished: boolean;
  minutes: number;
  /** Day of the latest session, or null. */
  lastDay: string | null;
}

export function buildBookViews(
  books: readonly Book[],
  sessions: readonly ReadingSession[],
): BookView[] {
  return books.map((book) => {
    const own = sessions
      .filter((session) => session.bookId === book.id)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    const progress = Math.min(
      book.total,
      own.reduce((sum, session) => sum + session.units, 0),
    );
    return {
      book,
      sessions: own,
      progress,
      fraction: progress / book.total,
      finished: progress >= book.total,
      minutes: own.reduce((sum, session) => sum + (session.minutes ?? 0), 0),
      lastDay: own[0]?.dayKey ?? null,
    };
  });
}

export interface ReadingResult {
  session: ReadingSession;
  book: Book;
  xp: XpChange | null;
  finished: boolean;
}

/**
 * Logs progress on a material. Units beyond what is left are ignored, so the progress
 * never passes the total and the XP never passes the material's reward.
 */
export async function logReading(
  storage: StorageAdapter,
  input: { bookId: string; units: number; minutes: number | null; note: string },
  now: Date,
): Promise<ReadingResult> {
  return storage.transaction(async (tx) => {
    const book = await tx.get('books', input.bookId);
    if (!book) throw new BookNotFoundError(input.bookId);
    const settings = await getSettings(tx);
    const earlier = await tx.findBy('readingSessions', 'bookId', book.id);
    const before = Math.min(
      book.total,
      earlier.reduce((sum, session) => sum + session.units, 0),
    );
    const units = Math.min(Math.floor(input.units), book.total - before);
    if (before >= book.total) throw new BookFinishedError();
    if (!(units >= 1)) throw new RangeError('A session needs at least one unit');

    // Pay the difference between what the new progress is worth and what was paid already,
    // so editing the total or the reward later can never lead to paying twice.
    let paid = 0;
    for (const session of earlier) {
      const transaction = session.xpTransactionId
        ? await tx.get('xpTransactions', session.xpTransactionId)
        : undefined;
      if (transaction && !transaction.reversedById) paid += transaction.amount;
    }
    const amount = Math.max(0, bookXpAt(book, before + units) - paid);

    const id = newId();
    let xp: XpChange | null = null;
    if (amount > 0) {
      const skillIds = (await Promise.all(book.skillIds.map((item) => tx.get('skills', item))))
        .filter((skill) => skill !== undefined)
        .map((skill) => skill.id);
      xp = await awardXp(tx, {
        amount,
        sourceKind: 'reading',
        sourceId: id,
        idempotencyKey: `reading:${id}`,
        attribute: 'knowledge',
        classId: null,
        skillIds,
        note: book.title,
        now,
      });
    }

    const session = readingSessionSchema.parse({
      id,
      bookId: book.id,
      dayKey: dayKey(now, settings.timeZone),
      units,
      minutes: input.minutes,
      note: input.note,
      xpTransactionId: xp?.transaction.id ?? null,
      createdAt: now.toISOString(),
    });
    await tx.put('readingSessions', session);

    const next: Book =
      book.status === 'reading'
        ? book
        : { ...book, status: 'reading', updatedAt: now.toISOString() };
    if (next !== book) await tx.put('books', next);
    return { session, book: next, xp, finished: before + units >= book.total };
  });
}

/** Removes the latest session of a material and takes its XP back. */
export async function undoLastReading(
  storage: StorageAdapter,
  bookId: string,
  now: Date,
): Promise<{ session: ReadingSession; xp: XpChange | null } | null> {
  return storage.transaction(async (tx) => {
    const sessions = (await tx.findBy('readingSessions', 'bookId', bookId)).sort((a, b) =>
      b.createdAt.localeCompare(a.createdAt),
    );
    const last = sessions[0];
    if (!last) return null;
    const xp = last.xpTransactionId ? await reverseXp(tx, last.xpTransactionId, now) : null;
    await tx.delete('readingSessions', last.id);
    return { session: last, xp };
  });
}
