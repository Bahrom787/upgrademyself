/**
 * Reward Shop and Inventory. System Credits — earned by doing quests — are exchanged for
 * rewards the player sets for themselves (an episode of a series, an hour of a game…).
 * There is no real money, no random prizes and nothing to lose.
 */
import {
  inventoryItemSchema,
  shopItemInputSchema,
  shopItemSchema,
  type InventoryItem,
  type ShopItem,
  type ShopItemInput,
} from '../model';
import type { StorageAdapter } from '../ports';
import { reverseCredits, spendCredits } from '../progression/ledger';
import { newId } from '../time';

export async function saveShopItem(
  storage: StorageAdapter,
  id: string | null,
  input: ShopItemInput,
  now: Date,
): Promise<ShopItem> {
  const iso = now.toISOString();
  const current = id ? await storage.get('shopItems', id) : undefined;
  const item = shopItemSchema.parse({
    ...shopItemInputSchema.parse(input),
    id: current?.id ?? newId(),
    archived: current?.archived ?? false,
    createdAt: current?.createdAt ?? iso,
    updatedAt: iso,
  });
  await storage.put('shopItems', item);
  return item;
}

/** Removes an item from the shop. Rewards already bought stay in the inventory. */
export async function deleteShopItem(storage: StorageAdapter, id: string): Promise<void> {
  await storage.delete('shopItems', id);
}

/** Buys a reward: the price leaves the balance and the reward goes to the inventory. */
export async function buyShopItem(
  storage: StorageAdapter,
  id: string,
  now: Date,
): Promise<InventoryItem> {
  return storage.transaction(async (tx) => {
    const item = await tx.get('shopItems', id);
    if (!item) throw new Error(`Shop item ${id} not found`);
    const purchaseId = newId();
    const spent = await spendCredits(tx, {
      amount: item.price,
      sourceKind: 'purchase',
      sourceId: purchaseId,
      idempotencyKey: `purchase:${purchaseId}`,
      note: item.name,
      now,
    });
    const owned = inventoryItemSchema.parse({
      id: purchaseId,
      shopItemId: item.id,
      name: item.name,
      price: item.price,
      currencyTransactionId: spent.transaction.id,
      purchasedAt: now.toISOString(),
      usedAt: null,
      refundedAt: null,
    });
    await tx.put('inventoryItems', owned);
    return owned;
  });
}

/** Marks a reward as used. It moves from the inventory to the history. */
export async function useInventoryItem(
  storage: StorageAdapter,
  id: string,
  now: Date,
): Promise<InventoryItem> {
  return storage.transaction(async (tx) => {
    const item = await tx.get('inventoryItems', id);
    if (!item) throw new Error(`Inventory item ${id} not found`);
    if (item.usedAt || item.refundedAt) return item;
    const next = { ...item, usedAt: now.toISOString() };
    await tx.put('inventoryItems', next);
    return next;
  });
}

/** Returns an unused reward and gets its credits back. */
export async function refundInventoryItem(
  storage: StorageAdapter,
  id: string,
  now: Date,
): Promise<InventoryItem> {
  return storage.transaction(async (tx) => {
    const item = await tx.get('inventoryItems', id);
    if (!item) throw new Error(`Inventory item ${id} not found`);
    if (item.usedAt || item.refundedAt) return item;
    await reverseCredits(tx, item.currencyTransactionId, now);
    const next = { ...item, refundedAt: now.toISOString() };
    await tx.put('inventoryItems', next);
    return next;
  });
}

/** Ideas for the first rewards. Names only; the player sets the prices. */
export const REWARD_IDEAS = ['episode', 'game', 'walk', 'treat', 'music', 'friends'] as const;
