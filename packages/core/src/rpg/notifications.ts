/** Notification Center: a local log of things worth knowing about. Nothing leaves the device. */
import { notificationSchema, type AppNotification, type NotificationKind } from '../model';
import type { StorageAdapter, StorageTx } from '../ports';
import { newId } from '../time';

const KEEP = 300;

export async function addNotification(
  tx: StorageTx,
  input: { kind: NotificationKind; title: string; body?: string; link?: string },
  now: Date,
): Promise<AppNotification> {
  const notification = notificationSchema.parse({
    id: newId(),
    kind: input.kind,
    title: input.title.slice(0, 120),
    body: (input.body ?? '').slice(0, 300),
    link: input.link ?? '',
    createdAt: now.toISOString(),
    readAt: null,
  });
  await tx.put('notifications', notification);
  return notification;
}

/** Adds a notification and trims the log to the most recent entries. */
export async function notify(
  storage: StorageAdapter,
  input: { kind: NotificationKind; title: string; body?: string; link?: string },
  now: Date,
): Promise<AppNotification> {
  return storage.transaction(async (tx) => {
    const added = await addNotification(tx, input, now);
    const all = (await tx.getAll('notifications')).sort((a, b) =>
      b.createdAt.localeCompare(a.createdAt),
    );
    for (const old of all.slice(KEEP)) await tx.delete('notifications', old.id);
    return added;
  });
}

/** Marks one notification, or all of them, as read. */
export async function markNotificationsRead(
  storage: StorageAdapter,
  id: string | null,
  now: Date,
): Promise<void> {
  await storage.transaction(async (tx) => {
    for (const item of await tx.getAll('notifications')) {
      if (item.readAt === null && (id === null || item.id === id)) {
        await tx.put('notifications', { ...item, readAt: now.toISOString() });
      }
    }
  });
}

/** Deletes one notification, or every read one when `id` is null. */
export async function deleteNotifications(
  storage: StorageAdapter,
  id: string | null,
): Promise<void> {
  await storage.transaction(async (tx) => {
    for (const item of await tx.getAll('notifications')) {
      if (id === null ? item.readAt !== null : item.id === id) {
        await tx.delete('notifications', item.id);
      }
    }
  });
}
