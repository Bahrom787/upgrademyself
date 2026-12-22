/**
 * Skill points. They are earned by levelling up and spent on upgrades — titles, frames,
 * looks, conveniences. Nothing here can add XP or raise a skill: real progress comes only
 * from real actions. Spending is fully reversible, at any time and at no cost.
 */
import {
  ATTRIBUTES,
  characterSchema,
  CUSTOM_UPGRADE_KINDS,
  PLAYER_ID,
  upgradePurchaseSchema,
  upgradeSchema,
  type Character,
  type Language,
  type Upgrade,
  type UpgradeKind,
  type UpgradePurchase,
  type XpTransaction,
} from '../model';
import type { StorageAdapter, StorageTx } from '../ports';
import { formulaFromSettings, getSettings } from '../settings';
import { levelProgress, skillPointsEarned, type XpFormula } from '../progression/xp';
import { newId } from '../time';
import { builtInUpgrades, EMBLEM_IDS } from './catalog';

export class InsufficientPointsError extends Error {
  constructor(
    readonly needed: number,
    readonly available: number,
  ) {
    super(`Needs ${needed} skill points, ${available} available`);
    this.name = 'InsufficientPointsError';
  }
}

export class UpgradeNotFoundError extends Error {
  constructor(id: string) {
    super(`Upgrade ${id} not found`);
    this.name = 'UpgradeNotFoundError';
  }
}

export class UpgradeNotOwnedError extends Error {
  constructor(id: string) {
    super(`Upgrade ${id} is not unlocked`);
    this.name = 'UpgradeNotOwnedError';
  }
}

const activeKey = (upgradeId: string): string => `upgrade:${upgradeId}`;

/**
 * The catalogue: built-in upgrades (with any saved edits applied) followed by the
 * user's own. Stored records override built-ins with the same id.
 */
export function upgradeCatalog(stored: readonly Upgrade[], language: Language): Upgrade[] {
  const saved = new Map(stored.map((upgrade) => [upgrade.id, upgrade]));
  const builtIn = builtInUpgrades(language).map((upgrade) => {
    const edit = saved.get(upgrade.id);
    // Kind and value of a built-in are fixed: they are what the app knows how to draw.
    return edit ? { ...edit, kind: upgrade.kind, value: upgrade.value, builtIn: true } : upgrade;
  });
  const builtInIds = new Set(builtIn.map((upgrade) => upgrade.id));
  const custom = stored
    .filter((upgrade) => !builtInIds.has(upgrade.id))
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  return [...builtIn, ...custom];
}

async function catalogOf(tx: StorageTx): Promise<Upgrade[]> {
  const settings = await getSettings(tx);
  return upgradeCatalog(await tx.getAll('upgrades'), settings.language);
}

async function requireCharacter(tx: StorageTx): Promise<Character> {
  const character = await tx.get('characters', PLAYER_ID);
  if (!character) throw new Error('Profile is not initialised');
  return character;
}

export const ownedPurchases = (purchases: readonly UpgradePurchase[]): UpgradePurchase[] =>
  purchases.filter((purchase) => purchase.refundedAt === null);

export const ownedUpgradeIds = (purchases: readonly UpgradePurchase[]): Set<string> =>
  new Set(ownedPurchases(purchases).map((purchase) => purchase.upgradeId));

const spentOn = (purchases: readonly UpgradePurchase[]): number =>
  ownedPurchases(purchases).reduce((sum, purchase) => sum + purchase.cost, 0);

async function syncSpent(tx: StorageTx, character: Character, now: Date): Promise<Character> {
  const next = characterSchema.parse({
    ...character,
    skillPointsSpent: spentOn(await tx.getAll('upgradePurchases')),
    updatedAt: now.toISOString(),
  });
  await tx.put('characters', next);
  return next;
}

export interface PurchaseResult {
  outcome: 'purchased' | 'already-owned';
  purchase: UpgradePurchase;
}

/** Unlocks an upgrade. Buying something already owned changes nothing. */
export async function purchaseUpgrade(
  storage: StorageAdapter,
  upgradeId: string,
  now: Date,
): Promise<PurchaseResult> {
  return storage.transaction(async (tx) => {
    const upgrade = (await catalogOf(tx)).find((item) => item.id === upgradeId);
    if (!upgrade) throw new UpgradeNotFoundError(upgradeId);
    const [existing] = await tx.findBy('upgradePurchases', 'activeKey', activeKey(upgradeId));
    if (existing) return { outcome: 'already-owned', purchase: existing };

    const character = await requireCharacter(tx);
    const settings = await getSettings(tx);
    const level = levelProgress(character.totalXp, formulaFromSettings(settings)).level;
    const earned = skillPointsEarned(level, settings.progression.skillPointsPerLevel);
    const available = earned - spentOn(await tx.getAll('upgradePurchases'));
    if (upgrade.cost > available) throw new InsufficientPointsError(upgrade.cost, available);

    const purchase = upgradePurchaseSchema.parse({
      id: newId(),
      upgradeId,
      name: upgrade.name,
      kind: upgrade.kind,
      cost: upgrade.cost,
      activeKey: activeKey(upgradeId),
      purchasedAt: now.toISOString(),
      refundedAt: null,
    });
    await tx.put('upgradePurchases', purchase);
    await syncSpent(tx, character, now);
    return { outcome: 'purchased', purchase };
  });
}

const SLOT_OF: Partial<Record<UpgradeKind, keyof Character['cosmetics']>> = {
  title: 'titleId',
  frame: 'frameId',
  accent: 'accentId',
  specialization: 'specializationId',
};

async function refundInTx(tx: StorageTx, purchase: UpgradePurchase, now: Date): Promise<void> {
  await tx.put('upgradePurchases', {
    ...purchase,
    activeKey: `refunded:${purchase.id}`,
    refundedAt: now.toISOString(),
  });
  // Take it off if it was being worn.
  const character = await requireCharacter(tx);
  const cosmetics = { ...character.cosmetics };
  for (const slot of Object.keys(cosmetics) as (keyof typeof cosmetics)[]) {
    if (cosmetics[slot] === purchase.upgradeId) cosmetics[slot] = null;
  }
  await tx.put('characters', { ...character, cosmetics });
}

/** Gives the points of one upgrade back and locks it again. */
export async function refundUpgrade(
  storage: StorageAdapter,
  upgradeId: string,
  now: Date,
): Promise<boolean> {
  return storage.transaction(async (tx) => {
    const [purchase] = await tx.findBy('upgradePurchases', 'activeKey', activeKey(upgradeId));
    if (!purchase) return false;
    await refundInTx(tx, purchase, now);
    await syncSpent(tx, await requireCharacter(tx), now);
    return true;
  });
}

/** Gives back every spent point. Returns how many upgrades were locked again. */
export async function resetUpgrades(storage: StorageAdapter, now: Date): Promise<number> {
  return storage.transaction(async (tx) => {
    const owned = ownedPurchases(await tx.getAll('upgradePurchases'));
    for (const purchase of owned) await refundInTx(tx, purchase, now);
    await syncSpent(tx, await requireCharacter(tx), now);
    return owned.length;
  });
}

/** Wears an unlocked cosmetic, or takes the slot off with `null`. */
export async function equipUpgrade(
  storage: StorageAdapter,
  slot: keyof Character['cosmetics'],
  upgradeId: string | null,
  now: Date,
): Promise<Character> {
  return storage.transaction(async (tx) => {
    const character = await requireCharacter(tx);
    if (upgradeId !== null) {
      const upgrade = (await catalogOf(tx)).find((item) => item.id === upgradeId);
      if (!upgrade || SLOT_OF[upgrade.kind] !== slot) throw new UpgradeNotFoundError(upgradeId);
      const [owned] = await tx.findBy('upgradePurchases', 'activeKey', activeKey(upgradeId));
      if (!owned) throw new UpgradeNotOwnedError(upgradeId);
    }
    const next = characterSchema.parse({
      ...character,
      cosmetics: { ...character.cosmetics, [slot]: upgradeId },
      updatedAt: now.toISOString(),
    });
    await tx.put('characters', next);
    return next;
  });
}

// ── Editor of the catalogue ──────────────────────────────────────────────────

export interface UpgradeDraft {
  /** null creates a new custom upgrade. */
  id: string | null;
  kind: UpgradeKind;
  name: string;
  description: string;
  cost: number;
  value: string;
}

/**
 * Saves a catalogue entry. New entries can be titles, specializations or collectibles;
 * for built-ins only the name, description and cost can change.
 */
export async function saveUpgrade(
  storage: StorageAdapter,
  draft: UpgradeDraft,
  now: Date,
): Promise<Upgrade> {
  return storage.transaction(async (tx) => {
    const iso = now.toISOString();
    const catalog = await catalogOf(tx);
    const current = draft.id ? catalog.find((item) => item.id === draft.id) : undefined;
    if (draft.id && !current) throw new UpgradeNotFoundError(draft.id);

    const kind = current?.kind ?? draft.kind;
    let value = current?.builtIn ? current.value : draft.value;
    if (!current?.builtIn) {
      if (!(CUSTOM_UPGRADE_KINDS as readonly string[]).includes(kind)) {
        throw new RangeError(`Custom upgrades cannot be of kind "${kind}"`);
      }
      if (kind === 'title') value = '';
      if (kind === 'specialization' && !(ATTRIBUTES as readonly string[]).includes(value)) {
        throw new RangeError('A specialization needs one of the attributes');
      }
      if (kind === 'collectible' && !(EMBLEM_IDS as readonly string[]).includes(value)) {
        throw new RangeError('A collectible needs one of the emblems');
      }
    }

    const upgrade = upgradeSchema.parse({
      id: current?.id ?? `custom-${newId()}`,
      kind,
      name: draft.name,
      description: draft.description,
      cost: draft.cost,
      value,
      builtIn: current?.builtIn ?? false,
      createdAt: current?.createdAt ?? iso,
      updatedAt: iso,
    });
    await tx.put('upgrades', upgrade);
    return upgrade;
  });
}

/**
 * Removes a custom upgrade, or the saved edits of a built-in one (it returns to its
 * defaults). Points spent on a removed custom upgrade are given back.
 */
export async function deleteUpgrade(storage: StorageAdapter, id: string, now: Date): Promise<void> {
  await storage.transaction(async (tx) => {
    const upgrade = (await catalogOf(tx)).find((item) => item.id === id);
    if (!upgrade) return;
    if (!upgrade.builtIn) {
      const [purchase] = await tx.findBy('upgradePurchases', 'activeKey', activeKey(id));
      if (purchase) {
        await refundInTx(tx, purchase, now);
        await syncSpent(tx, await requireCharacter(tx), now);
      }
    }
    await tx.delete('upgrades', id);
  });
}

// ── History ──────────────────────────────────────────────────────────────────

export interface PointEvent {
  at: string;
  kind: 'earned' | 'spent' | 'refunded';
  /** Positive when points arrive, negative when they are spent. */
  amount: number;
  /** Level reached, for `earned`. */
  level: number | null;
  /** Upgrade name, for `spent` and `refunded`. */
  name: string;
}

/**
 * Everything that happened to skill points, newest first: points earned at each level-up
 * (replayed from the XP ledger) and every purchase and refund.
 */
export function skillPointHistory(
  ledger: readonly XpTransaction[],
  purchases: readonly UpgradePurchase[],
  formula: XpFormula,
  pointsPerLevel: number,
): PointEvent[] {
  const events: PointEvent[] = [];
  let total = 0;
  let highest = 1;
  for (const entry of [...ledger].sort((a, b) => a.createdAt.localeCompare(b.createdAt))) {
    total = Math.max(0, total + entry.amount);
    const level = levelProgress(total, formula).level;
    // A level regained after an undo does not pay twice.
    for (let reached = highest + 1; reached <= level; reached += 1) {
      if (pointsPerLevel > 0) {
        events.push({
          at: entry.createdAt,
          kind: 'earned',
          amount: pointsPerLevel,
          level: reached,
          name: '',
        });
      }
    }
    highest = Math.max(highest, level);
  }
  for (const purchase of purchases) {
    events.push({
      at: purchase.purchasedAt,
      kind: 'spent',
      amount: -purchase.cost,
      level: null,
      name: purchase.name,
    });
    if (purchase.refundedAt) {
      events.push({
        at: purchase.refundedAt,
        kind: 'refunded',
        amount: purchase.cost,
        level: null,
        name: purchase.name,
      });
    }
  }
  return events.sort((a, b) => b.at.localeCompare(a.at));
}
