/**
 * Knowledge base: Markdown notes in folders, connected by `[[wiki links]]`.
 * Links are resolved by title, so backlinks and the graph are always derived, never stored.
 */
import { noteInputSchema, noteSchema, type Note, type NoteInput } from '../model';
import type { StorageAdapter } from '../ports';
import { newId } from '../time';

export class NoteNotFoundError extends Error {
  constructor(id: string) {
    super(`Note ${id} not found`);
    this.name = 'NoteNotFoundError';
  }
}

/** `  A // B /` → `A/B`. */
export function normaliseFolder(folder: string): string {
  return folder
    .split('/')
    .map((part) => part.trim())
    .filter(Boolean)
    .join('/');
}

function clean(input: NoteInput): NoteInput {
  const parsed = noteInputSchema.parse(input);
  return { ...parsed, folder: normaliseFolder(parsed.folder), tags: [...new Set(parsed.tags)] };
}

export async function createNote(
  storage: StorageAdapter,
  input: NoteInput,
  now: Date,
): Promise<Note> {
  const iso = now.toISOString();
  const note = noteSchema.parse({ ...clean(input), id: newId(), createdAt: iso, updatedAt: iso });
  await storage.put('notes', note);
  return note;
}

const LINK = /\[\[([^\]|\n]+)(?:\|([^\]\n]+))?\]\]/g;
const key = (title: string): string => title.trim().toLocaleLowerCase();

/** Titles a note links to, in order of first appearance, without duplicates. */
export function extractLinks(body: string): string[] {
  const seen = new Set<string>();
  const titles: string[] = [];
  for (const match of body.matchAll(LINK)) {
    const title = (match[1] ?? '').trim();
    if (title && !seen.has(key(title))) {
      seen.add(key(title));
      titles.push(title);
    }
  }
  return titles;
}

/**
 * Saves a note. When its title changes, links to the old title in other notes are
 * rewritten, so renaming never breaks the web of notes.
 */
export async function updateNote(
  storage: StorageAdapter,
  id: string,
  input: NoteInput,
  now: Date,
): Promise<Note> {
  return storage.transaction(async (tx) => {
    const current = await tx.get('notes', id);
    if (!current) throw new NoteNotFoundError(id);
    const iso = now.toISOString();
    const next = noteSchema.parse({ ...current, ...clean(input), id, updatedAt: iso });
    await tx.put('notes', next);

    if (key(current.title) !== key(next.title)) {
      for (const other of await tx.getAll('notes')) {
        if (other.id === id) continue;
        const body = other.body.replace(LINK, (whole, title: string, label?: string) =>
          key(title) === key(current.title)
            ? `[[${next.title}${label ? `|${label}` : ''}]]`
            : whole,
        );
        if (body !== other.body) await tx.put('notes', { ...other, body, updatedAt: iso });
      }
    }
    return next;
  });
}

export async function deleteNote(storage: StorageAdapter, id: string): Promise<void> {
  await storage.delete('notes', id);
}

export interface NoteGraph {
  /** note id → ids of the notes it links to. */
  outgoing: Map<string, string[]>;
  /** note id → ids of the notes that link to it. */
  backlinks: Map<string, string[]>;
  /** note id → linked titles that no note has yet. */
  missing: Map<string, string[]>;
}

export function buildNoteGraph(notes: readonly Note[]): NoteGraph {
  const byTitle = new Map(notes.map((note) => [key(note.title), note.id]));
  const graph: NoteGraph = { outgoing: new Map(), backlinks: new Map(), missing: new Map() };
  for (const note of notes) {
    const targets: string[] = [];
    const missing: string[] = [];
    for (const title of extractLinks(note.body)) {
      const target = byTitle.get(key(title));
      if (!target) missing.push(title);
      else if (target !== note.id) targets.push(target);
    }
    graph.outgoing.set(note.id, targets);
    graph.missing.set(note.id, missing);
    for (const target of targets) {
      graph.backlinks.set(target, [...(graph.backlinks.get(target) ?? []), note.id]);
    }
  }
  return graph;
}

/** Every folder path that exists, parents included, sorted. */
export function folderPaths(notes: readonly Note[]): string[] {
  const paths = new Set<string>();
  for (const note of notes) {
    const parts = note.folder.split('/').filter(Boolean);
    for (let depth = 1; depth <= parts.length; depth += 1) {
      paths.add(parts.slice(0, depth).join('/'));
    }
  }
  return [...paths].sort((a, b) => a.localeCompare(b));
}

/** Notes whose title, text or tags contain every word of the query; title matches first. */
export function searchNotes(notes: readonly Note[], query: string): Note[] {
  const words = query.toLocaleLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [...notes];
  const scored: { note: Note; score: number }[] = [];
  for (const note of notes) {
    const title = note.title.toLocaleLowerCase();
    const rest = `${note.body}\n${note.tags.join(' ')}\n${note.folder}`.toLocaleLowerCase();
    if (!words.every((word) => title.includes(word) || rest.includes(word))) continue;
    scored.push({ note, score: words.filter((word) => title.includes(word)).length });
  }
  return scored
    .sort((a, b) => b.score - a.score || b.note.updatedAt.localeCompare(a.note.updatedAt))
    .map((item) => item.note);
}

/** A note as a standalone Markdown file. */
export function noteToMarkdown(note: Note): string {
  const tags =
    note.tags.length > 0 ? `\n\nTags: ${note.tags.map((tag) => `#${tag}`).join(' ')}` : '';
  return `# ${note.title}\n\n${note.body.trim()}${tags}\n`;
}
