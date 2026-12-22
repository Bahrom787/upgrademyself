/**
 * XP and currency ledgers.
 *
 * Every change to XP or System Credits is an append-only transaction. The character
 * record only caches the sums. Awards are idempotent (unique idempotencyKey) and can be
 * reversed exactly once by a compensating negative transaction.
 */
import {
  PLAYER_ID,
  type Character,
  type CurrencyTransaction,
  type LedgerSourceKind,
  type XpTransaction,
} from '../model';
import type { StorageTx } from '../ports';
import { formulaFromSettings, getSettings } from '../settings';
import { newId } from '../time';
import { rankForLevel, type Rank } from './ranks';
import { levelProgress, type LevelProgress } from './xp';

export class ProfileNotInitializedError extends Error {
  constructor() {
    super('Profile is not initialized');
    this.name = 'ProfileNotInitializedError';
  }
}

export async function requireCharacter(tx: StorageTx): Promise<Character> {
  const character = await tx.get('characters', PLAYER_ID);
  if (!character) throw new ProfileNotInitializedError();
  return character;
}

function assertAmount(amount: number): void {
  if (!Number.isInteger(amount) || amount < 0) {
    throw new RangeError(`Amount must be a non-negative integer, got ${amount}`);
  }
}

// ── XP ───────────────────────────────────────────────────────────────────────

export interface AwardXpInput {
  amount: number;
  sourceKind: Exclude<LedgerSourceKind, 'reversal'>;
  sourceId: string | null;
  idempotencyKey: string;
  attribute: string | null;
  classId: string | null;
  /** Skills that share the amount equally. */
  skillIds?: readonly string[];
  note: string;
  now: Date;
}

export interface XpChange {
  transaction: XpTransaction;
  /** True when this key was already processed; nothing was changed. */
  duplicate: boolean;
  before: LevelProgress;
  after: LevelProgress;
  /** Positive on level-up, negative when a reversal crosses a level boundary. */
  levelDelta: number;
  rankBefore: Rank;
  rankAfter: Rank;
}

async function applyXp(
  tx: StorageTx,
  character: Character,
  transaction: XpTransaction,
  now: Date,
): Promise<XpChange> {
  const formula = formulaFromSettings(await getSettings(tx, now));
  const before = levelProgress(character.totalXp, formula);
  const totalXp = Math.max(0, character.totalXp + transaction.amount);
  await tx.put('xpTransactions', transaction);
  await tx.put('characters', { ...character, totalXp, updatedAt: now.toISOString() });
  const after = levelProgress(totalXp, formula);
  return {
    transaction,
    duplicate: false,
    before,
    after,
    levelDelta: after.level - before.level,
    rankBefore: rankForLevel(before.level),
    rankAfter: rankForLevel(after.level),
  };
}

async function unchangedXp(
  tx: StorageTx,
  character: Character,
  transaction: XpTransaction,
  now: Date,
): Promise<XpChange> {
  const progress = levelProgress(
    character.totalXp,
    formulaFromSettings(await getSettings(tx, now)),
  );
  const rank = rankForLevel(progress.level);
  return {
    transaction,
    duplicate: true,
    before: progress,
    after: progress,
    levelDelta: 0,
    rankBefore: rank,
    rankAfter: rank,
  };
}

/** Awards XP. Must be called inside a storage transaction. */
export async function awardXp(tx: StorageTx, input: AwardXpInput): Promise<XpChange> {
  assertAmount(input.amount);
  const character = await requireCharacter(tx);
  const [existing] = await tx.findBy('xpTransactions', 'idempotencyKey', input.idempotencyKey);
  if (existing) return unchangedXp(tx, character, existing, input.now);

  return applyXp(
    tx,
    character,
    {
      id: newId(),
      amount: input.amount,
      sourceKind: input.sourceKind,
      sourceId: input.sourceId,
      idempotencyKey: input.idempotencyKey,
      attribute: input.attribute,
      classId: input.classId,
      skillIds: [...(input.skillIds ?? [])],
      reversesId: null,
      reversedById: null,
      note: input.note,
      createdAt: input.now.toISOString(),
    },
    input.now,
  );
}

/** Cancels a previously awarded XP transaction. Reversing twice is a no-op. */
export async function reverseXp(
  tx: StorageTx,
  transactionId: string,
  now: Date,
): Promise<XpChange> {
  const character = await requireCharacter(tx);
  const original = await tx.get('xpTransactions', transactionId);
  if (!original) throw new Error(`XP transaction ${transactionId} not found`);
  if (original.sourceKind === 'reversal') throw new Error('A reversal cannot be reversed');
  if (original.reversedById) {
    const reversal = await tx.get('xpTransactions', original.reversedById);
    return unchangedXp(tx, character, reversal ?? original, now);
  }

  const reversal: XpTransaction = {
    id: newId(),
    amount: -original.amount,
    sourceKind: 'reversal',
    sourceId: original.id,
    idempotencyKey: `reversal:${original.id}`,
    attribute: original.attribute,
    classId: original.classId,
    skillIds: original.skillIds ?? [],
    reversesId: original.id,
    reversedById: null,
    note: original.note,
    createdAt: now.toISOString(),
  };
  await tx.put('xpTransactions', { ...original, reversedById: reversal.id });
  return applyXp(tx, character, reversal, now);
}

// ── System Credits ───────────────────────────────────────────────────────────

export interface AwardCreditsInput {
  amount: number;
  sourceKind: Exclude<LedgerSourceKind, 'reversal'>;
  sourceId: string | null;
  idempotencyKey: string;
  note: string;
  now: Date;
}

export interface CreditChange {
  transaction: CurrencyTransaction;
  duplicate: boolean;
  balance: number;
}

export async function awardCredits(tx: StorageTx, input: AwardCreditsInput): Promise<CreditChange> {
  assertAmount(input.amount);
  const character = await requireCharacter(tx);
  const [existing] = await tx.findBy(
    'currencyTransactions',
    'idempotencyKey',
    input.idempotencyKey,
  );
  if (existing) return { transaction: existing, duplicate: true, balance: character.credits };

  const transaction: CurrencyTransaction = {
    id: newId(),
    amount: input.amount,
    sourceKind: input.sourceKind,
    sourceId: input.sourceId,
    idempotencyKey: input.idempotencyKey,
    reversesId: null,
    reversedById: null,
    note: input.note,
    createdAt: input.now.toISOString(),
  };
  const balance = character.credits + input.amount;
  await tx.put('currencyTransactions', transaction);
  await tx.put('characters', {
    ...character,
    credits: balance,
    updatedAt: input.now.toISOString(),
  });
  return { transaction, duplicate: false, balance };
}

export async function reverseCredits(
  tx: StorageTx,
  transactionId: string,
  now: Date,
): Promise<CreditChange> {
  const character = await requireCharacter(tx);
  const original = await tx.get('currencyTransactions', transactionId);
  if (!original) throw new Error(`Currency transaction ${transactionId} not found`);
  if (original.sourceKind === 'reversal') throw new Error('A reversal cannot be reversed');
  if (original.reversedById) {
    const reversal = await tx.get('currencyTransactions', original.reversedById);
    return { transaction: reversal ?? original, duplicate: true, balance: character.credits };
  }

  const reversal: CurrencyTransaction = {
    id: newId(),
    amount: -original.amount,
    sourceKind: 'reversal',
    sourceId: original.id,
    idempotencyKey: `reversal:${original.id}`,
    reversesId: original.id,
    reversedById: null,
    note: original.note,
    createdAt: now.toISOString(),
  };
  const balance = character.credits - original.amount;
  await tx.put('currencyTransactions', { ...original, reversedById: reversal.id });
  await tx.put('currencyTransactions', reversal);
  await tx.put('characters', { ...character, credits: balance, updatedAt: now.toISOString() });
  return { transaction: reversal, duplicate: false, balance };
}

export class InsufficientCreditsError extends Error {
  constructor(
    readonly needed: number,
    readonly balance: number,
  ) {
    super(`Needs ${needed} credits, ${balance} available`);
    this.name = 'InsufficientCreditsError';
  }
}

/**
 * Spends credits: a negative ledger entry. The balance can never go below zero.
 * Reversing the entry (a refund) gives the credits back.
 */
export async function spendCredits(tx: StorageTx, input: AwardCreditsInput): Promise<CreditChange> {
  assertAmount(input.amount);
  const character = await requireCharacter(tx);
  const [existing] = await tx.findBy(
    'currencyTransactions',
    'idempotencyKey',
    input.idempotencyKey,
  );
  if (existing) return { transaction: existing, duplicate: true, balance: character.credits };
  if (input.amount > character.credits) {
    throw new InsufficientCreditsError(input.amount, character.credits);
  }
  const transaction: CurrencyTransaction = {
    id: newId(),
    amount: -input.amount,
    sourceKind: input.sourceKind,
    sourceId: input.sourceId,
    idempotencyKey: input.idempotencyKey,
    reversesId: null,
    reversedById: null,
    note: input.note,
    createdAt: input.now.toISOString(),
  };
  const balance = character.credits - input.amount;
  await tx.put('currencyTransactions', transaction);
  await tx.put('characters', {
    ...character,
    credits: balance,
    updatedAt: input.now.toISOString(),
  });
  return { transaction, duplicate: false, balance };
}
