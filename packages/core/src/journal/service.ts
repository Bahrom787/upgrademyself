/**
 * Private journal. It can be locked with a passphrase: entries are then encrypted with
 * AES-GCM under a key derived by PBKDF2, the key lives only in memory, and backups hold
 * ciphertext. A forgotten passphrase cannot be recovered — there is no back door.
 */
import {
  appSettingsSchema,
  journalEntrySchema,
  SETTINGS_ID,
  type AppSettings,
  type JournalEntry,
} from '../model';
import type { StorageAdapter, StorageTx } from '../ports';
import { awardXp, type XpChange } from '../progression/ledger';
import { getSettings } from '../settings';
import { dayKey, newId } from '../time';

export const JOURNAL_XP = 10;
export const JOURNAL_MIN_PASSPHRASE = 6;
export const JOURNAL_KDF_ITERATIONS = 250_000;
const CHECK_TEXT = 'system-journal-v1';

export class JournalLockedError extends Error {
  constructor() {
    super('The journal is locked');
    this.name = 'JournalLockedError';
  }
}

export class WrongPassphraseError extends Error {
  constructor() {
    super('Wrong passphrase');
    this.name = 'WrongPassphraseError';
  }
}

export class WeakPassphraseError extends Error {
  constructor() {
    super(`The passphrase needs at least ${JOURNAL_MIN_PASSPHRASE} characters`);
    this.name = 'WeakPassphraseError';
  }
}

// ── Crypto ───────────────────────────────────────────────────────────────────

const subtle = (): SubtleCrypto => globalThis.crypto.subtle;

function toBase64(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function fromBase64(text: string): Uint8Array<ArrayBuffer> {
  const binary = atob(text);
  const bytes = new Uint8Array(new ArrayBuffer(binary.length));
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return bytes;
}

export async function deriveJournalKey(
  passphrase: string,
  salt: string,
  iterations: number,
): Promise<CryptoKey> {
  const material = await subtle().importKey(
    'raw',
    new TextEncoder().encode(passphrase),
    'PBKDF2',
    false,
    ['deriveKey'],
  );
  return subtle().deriveKey(
    { name: 'PBKDF2', hash: 'SHA-256', salt: fromBase64(salt), iterations },
    material,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

/** Base64 of a fresh 12-byte IV followed by the ciphertext. */
export async function encryptText(cryptoKey: CryptoKey, plain: string): Promise<string> {
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(new ArrayBuffer(12)));
  const cipher = new Uint8Array(
    await subtle().encrypt({ name: 'AES-GCM', iv }, cryptoKey, new TextEncoder().encode(plain)),
  );
  const joined = new Uint8Array(iv.length + cipher.length);
  joined.set(iv);
  joined.set(cipher, iv.length);
  return toBase64(joined);
}

export async function decryptText(cryptoKey: CryptoKey, payload: string): Promise<string> {
  try {
    const bytes = fromBase64(payload);
    const plain = await subtle().decrypt(
      { name: 'AES-GCM', iv: bytes.slice(0, 12) },
      cryptoKey,
      bytes.slice(12),
    );
    return new TextDecoder().decode(plain);
  } catch {
    throw new WrongPassphraseError();
  }
}

// ── Entries ──────────────────────────────────────────────────────────────────

export interface JournalText {
  title: string;
  body: string;
  tags: string[];
}

export function journalLocked(settings: AppSettings): boolean {
  return settings.journal.lock !== null;
}

/** The readable content of an entry. Needs the key when the entry is encrypted. */
export async function readJournalEntry(
  entry: JournalEntry,
  cryptoKey: CryptoKey | null,
): Promise<JournalText> {
  if (!entry.encrypted) return { title: entry.title, body: entry.body, tags: entry.tags };
  if (!cryptoKey) throw new JournalLockedError();
  const parsed = JSON.parse(await decryptText(cryptoKey, entry.body)) as Partial<JournalText>;
  return {
    title: typeof parsed.title === 'string' ? parsed.title : '',
    body: typeof parsed.body === 'string' ? parsed.body : '',
    tags: Array.isArray(parsed.tags) ? parsed.tags.filter((tag) => typeof tag === 'string') : [],
  };
}

async function seal(
  text: JournalText,
  cryptoKey: CryptoKey | null,
): Promise<Pick<JournalEntry, 'encrypted' | 'title' | 'body' | 'tags'>> {
  const clean: JournalText = {
    title: text.title.trim().slice(0, 160),
    body: text.body.slice(0, 200_000),
    tags: [...new Set(text.tags.map((tag) => tag.trim()).filter(Boolean))].slice(0, 12),
  };
  if (!cryptoKey) return { encrypted: false, ...clean };
  return {
    encrypted: true,
    title: '',
    tags: [],
    body: await encryptText(cryptoKey, JSON.stringify(clean)),
  };
}

export interface SaveJournalResult {
  entry: JournalEntry;
  /** XP for the first entry written about today; null otherwise. */
  xp: XpChange | null;
}

/**
 * Creates or updates an entry. Writing about today earns a small reward once per day;
 * entries about other days earn nothing, so back-filling cannot be used to farm XP.
 */
export async function saveJournalEntry(
  storage: StorageAdapter,
  input: { id: string | null; date: string } & JournalText,
  cryptoKey: CryptoKey | null,
  now: Date,
): Promise<SaveJournalResult> {
  if (!input.body.trim() && !input.title.trim()) throw new RangeError('An entry needs some text');
  return storage.transaction(async (tx) => {
    const settings = await getSettings(tx);
    if (journalLocked(settings) && !cryptoKey) throw new JournalLockedError();
    const key = journalLocked(settings) ? cryptoKey : null;
    const iso = now.toISOString();
    const current = input.id ? await tx.get('journalEntries', input.id) : undefined;

    let xp: XpChange | null = null;
    let xpTransactionId = current?.xpTransactionId ?? null;
    if (!current && input.date === dayKey(now, settings.timeZone)) {
      const change = await awardXp(tx, {
        amount: JOURNAL_XP,
        sourceKind: 'journal',
        sourceId: input.date,
        idempotencyKey: `journal:${input.date}`,
        attribute: 'wisdom',
        classId: null,
        skillIds: [],
        note: '',
        now,
      });
      if (!change.duplicate) {
        xp = change;
        xpTransactionId = change.transaction.id;
      }
    }

    const entry = journalEntrySchema.parse({
      id: current?.id ?? newId(),
      date: input.date,
      ...(await seal(input, key)),
      xpTransactionId,
      createdAt: current?.createdAt ?? iso,
      updatedAt: iso,
    });
    await tx.put('journalEntries', entry);
    return { entry, xp };
  });
}

/** Deletes an entry. The day's reward stays: it was earned by writing. */
export async function deleteJournalEntry(storage: StorageAdapter, id: string): Promise<void> {
  await storage.delete('journalEntries', id);
}

// ── Lock ─────────────────────────────────────────────────────────────────────

async function rewriteAll(
  tx: StorageTx,
  from: CryptoKey | null,
  to: CryptoKey | null,
  now: Date,
): Promise<void> {
  for (const entry of await tx.getAll('journalEntries')) {
    const text = await readJournalEntry(entry, from);
    await tx.put(
      'journalEntries',
      journalEntrySchema.parse({
        ...entry,
        ...(await seal(text, to)),
        updatedAt: now.toISOString(),
      }),
    );
  }
}

async function putLock(
  tx: StorageTx,
  lock: AppSettings['journal']['lock'],
  now: Date,
): Promise<void> {
  const current = await getSettings(tx, now);
  await tx.put(
    'settings',
    appSettingsSchema.parse({
      ...current,
      journal: { lock },
      id: SETTINGS_ID,
      updatedAt: now.toISOString(),
    }),
  );
}

async function makeLock(
  passphrase: string,
  iterations: number,
): Promise<{ lock: NonNullable<AppSettings['journal']['lock']>; cryptoKey: CryptoKey }> {
  if (passphrase.length < JOURNAL_MIN_PASSPHRASE) throw new WeakPassphraseError();
  const salt = toBase64(globalThis.crypto.getRandomValues(new Uint8Array(new ArrayBuffer(16))));
  const cryptoKey = await deriveJournalKey(passphrase, salt, iterations);
  return { lock: { salt, iterations, check: await encryptText(cryptoKey, CHECK_TEXT) }, cryptoKey };
}

/** Turns the lock on and encrypts every existing entry. Returns the key for this session. */
export async function enableJournalLock(
  storage: StorageAdapter,
  passphrase: string,
  now: Date,
  iterations: number = JOURNAL_KDF_ITERATIONS,
): Promise<CryptoKey> {
  const { lock, cryptoKey } = await makeLock(passphrase, iterations);
  await storage.transaction(async (tx) => {
    if (journalLocked(await getSettings(tx))) throw new JournalLockedError();
    await rewriteAll(tx, null, cryptoKey, now);
    await putLock(tx, lock, now);
  });
  return cryptoKey;
}

/** Checks a passphrase and returns the key, or throws WrongPassphraseError. */
export async function unlockJournal(
  storage: StorageAdapter,
  passphrase: string,
): Promise<CryptoKey> {
  const { lock } = (await getSettings(storage)).journal;
  if (!lock) throw new Error('The journal has no lock');
  const cryptoKey = await deriveJournalKey(passphrase, lock.salt, lock.iterations);
  if ((await decryptText(cryptoKey, lock.check)) !== CHECK_TEXT) throw new WrongPassphraseError();
  return cryptoKey;
}

/** Turns the lock off and stores every entry as plain text again. */
export async function disableJournalLock(
  storage: StorageAdapter,
  cryptoKey: CryptoKey,
  now: Date,
): Promise<void> {
  await storage.transaction(async (tx) => {
    await rewriteAll(tx, cryptoKey, null, now);
    await putLock(tx, null, now);
  });
}

/** Re-encrypts the journal under a new passphrase. Returns the new key. */
export async function changeJournalPassphrase(
  storage: StorageAdapter,
  cryptoKey: CryptoKey,
  passphrase: string,
  now: Date,
  iterations: number = JOURNAL_KDF_ITERATIONS,
): Promise<CryptoKey> {
  const next = await makeLock(passphrase, iterations);
  await storage.transaction(async (tx) => {
    await rewriteAll(tx, cryptoKey, next.cryptoKey, now);
    await putLock(tx, next.lock, now);
  });
  return next.cryptoKey;
}

/** The whole journal as one Markdown document, newest first. */
export function journalToMarkdown(entries: readonly ({ date: string } & JournalText)[]): string {
  return [...entries]
    .sort((a, b) => b.date.localeCompare(a.date))
    .map((entry) => {
      const tags =
        entry.tags.length > 0 ? `\n\n${entry.tags.map((tag) => `#${tag}`).join(' ')}` : '';
      return `## ${entry.date}${entry.title ? ` — ${entry.title}` : ''}\n\n${entry.body.trim()}${tags}\n`;
    })
    .join('\n');
}
