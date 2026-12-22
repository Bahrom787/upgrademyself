/**
 * Backup Engine: full JSON snapshots with an integrity checksum.
 * Imported data is untrusted — every record is validated before anything is written.
 */
import { PLAYER_ID, tableSchemas, type TableName, type Tables } from './model';
import { SCHEMA_VERSION, TABLE_NAMES, TABLES_BY_VERSION, type StorageAdapter } from './ports';

export const SNAPSHOT_FORMAT = 'system-personal-evolution';

export type SnapshotTables = { [K in TableName]: Tables[K][] };

export interface Snapshot {
  format: typeof SNAPSHOT_FORMAT;
  schemaVersion: number;
  exportedAt: string;
  /** SHA-256 of the canonical JSON of `tables`. */
  checksum: string;
  tables: SnapshotTables;
}

/** JSON with object keys sorted, so equal data always produces the same string. */
export function stableStringify(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
  if (value !== null && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    const body = Object.keys(record)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${stableStringify(record[key])}`)
      .join(',');
    return `{${body}}`;
  }
  return JSON.stringify(value) ?? 'null';
}

async function sha256(text: string): Promise<string> {
  const digest = await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

function sortedById<T extends { id: string }>(records: T[]): T[] {
  return [...records].sort((a, b) => a.id.localeCompare(b.id));
}

/**
 * Checksum over the tables of one schema version, exactly as they were written.
 * Older backups are verified against their own table list, before any upgrade.
 */
export async function checksumOf(
  tables: Readonly<Record<string, readonly { id: string }[]>>,
  schemaVersion: number = SCHEMA_VERSION,
): Promise<string> {
  const names = TABLES_BY_VERSION[schemaVersion] ?? TABLE_NAMES;
  const canonical = names.map((name) => [name, sortedById([...(tables[name] ?? [])])]);
  return sha256(stableStringify(canonical));
}

export async function exportSnapshot(storage: StorageAdapter, now: Date): Promise<Snapshot> {
  const tables = await storage.transaction(async (tx) => {
    const result: Partial<Record<TableName, unknown[]>> = {};
    for (const name of TABLE_NAMES) {
      result[name] = sortedById<{ id: string }>(await tx.getAll(name));
    }
    return result as SnapshotTables;
  });
  return {
    format: SNAPSHOT_FORMAT,
    schemaVersion: SCHEMA_VERSION,
    exportedAt: now.toISOString(),
    checksum: await checksumOf(tables),
    tables,
  };
}

export type SnapshotErrorCode =
  'not-a-snapshot' | 'newer-version' | 'invalid-records' | 'checksum-mismatch';

export type SnapshotSummary = Record<TableName, number>;

export type ParsedSnapshot =
  | { ok: true; snapshot: Snapshot; summary: SnapshotSummary }
  | { ok: false; error: SnapshotErrorCode; detail?: string };

/** Validates untrusted input and returns a snapshot that is safe to import. */
export async function parseSnapshot(raw: unknown): Promise<ParsedSnapshot> {
  if (raw === null || typeof raw !== 'object') return { ok: false, error: 'not-a-snapshot' };
  const candidate = raw as Partial<Snapshot>;
  if (
    candidate.format !== SNAPSHOT_FORMAT ||
    typeof candidate.schemaVersion !== 'number' ||
    typeof candidate.checksum !== 'string' ||
    candidate.tables === null ||
    typeof candidate.tables !== 'object'
  ) {
    return { ok: false, error: 'not-a-snapshot' };
  }
  if (candidate.schemaVersion > SCHEMA_VERSION) return { ok: false, error: 'newer-version' };
  if (!TABLES_BY_VERSION[candidate.schemaVersion]) return { ok: false, error: 'not-a-snapshot' };

  // 1. Integrity: the file must be exactly what was exported.
  const source = candidate.tables as Record<string, unknown>;
  const rawTables: Record<string, { id: string }[]> = {};
  for (const name of TABLE_NAMES) {
    const rows = source[name] ?? [];
    const wellFormed =
      Array.isArray(rows) &&
      rows.every((row) => row !== null && typeof row === 'object' && typeof row.id === 'string');
    if (!wellFormed) return { ok: false, error: 'invalid-records', detail: name };
    rawTables[name] = rows as { id: string }[];
  }
  if ((await checksumOf(rawTables, candidate.schemaVersion)) !== candidate.checksum) {
    return { ok: false, error: 'checksum-mismatch' };
  }

  // 2. Validation, which also upgrades older records: fields added in later schema
  //    versions get their defaults.
  const tables: Partial<Record<TableName, unknown[]>> = {};
  const summary = {} as SnapshotSummary;
  for (const name of TABLE_NAMES) {
    const parsed: unknown[] = [];
    for (const row of rawTables[name] ?? []) {
      const result = tableSchemas[name].safeParse(row);
      if (!result.success) {
        return {
          ok: false,
          error: 'invalid-records',
          detail: `${name}: ${result.error.issues[0]?.path.join('.') ?? ''}`,
        };
      }
      parsed.push(result.data);
    }
    tables[name] = parsed;
    summary[name] = parsed.length;
  }

  const typed = tables as SnapshotTables;
  return {
    ok: true,
    summary,
    snapshot: {
      format: SNAPSHOT_FORMAT,
      schemaVersion: SCHEMA_VERSION,
      exportedAt: typeof candidate.exportedAt === 'string' ? candidate.exportedAt : '',
      checksum: await checksumOf(typed),
      tables: typed,
    },
  };
}

/**
 * Replaces all local data with the snapshot, atomically. Callers must have the user's
 * confirmation and should export a safety snapshot first.
 */
export async function importSnapshot(storage: StorageAdapter, snapshot: Snapshot): Promise<void> {
  await storage.transaction(async (tx) => {
    for (const name of TABLE_NAMES) {
      for (const record of await tx.getAll(name)) await tx.delete(name, record.id);
    }
    for (const name of TABLE_NAMES) {
      for (const record of snapshot.tables[name]) await tx.put(name, record);
    }

    // The ledgers are the source of truth: recompute the cached totals.
    const character = await tx.get('characters', PLAYER_ID);
    if (character) {
      const xp = (await tx.getAll('xpTransactions')).reduce((sum, item) => sum + item.amount, 0);
      const credits = (await tx.getAll('currencyTransactions')).reduce(
        (sum, item) => sum + item.amount,
        0,
      );
      await tx.put('characters', { ...character, totalXp: Math.max(0, xp), credits });
    }
  });
}
