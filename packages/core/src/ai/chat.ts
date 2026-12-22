/** Conversations, messages and the assistant's long-term memory. All of it stays local. */
import {
  aiConversationSchema,
  aiMemorySchema,
  aiMessageSchema,
  type AiAction,
  type AiConversation,
  type AiMemory,
  type AiMessage,
  type XpTransaction,
} from '../model';
import type { StorageAdapter } from '../ports';
import { dayKey, newId } from '../time';
import { visibleAnswer } from './stream';

export async function createConversation(
  storage: StorageAdapter,
  title: string,
  now: Date,
): Promise<AiConversation> {
  const iso = now.toISOString();
  const conversation = aiConversationSchema.parse({
    id: newId(),
    title: title.trim().replace(/\s+/g, ' ').slice(0, 60),
    createdAt: iso,
    updatedAt: iso,
  });
  await storage.put('aiConversations', conversation);
  return conversation;
}

export async function renameConversation(
  storage: StorageAdapter,
  id: string,
  title: string,
  now: Date,
): Promise<void> {
  await storage.transaction(async (tx) => {
    const current = await tx.get('aiConversations', id);
    if (!current) return;
    await tx.put(
      'aiConversations',
      aiConversationSchema.parse({
        ...current,
        title: title.trim().slice(0, 120),
        updatedAt: now.toISOString(),
      }),
    );
  });
}

/** Deletes a conversation with its messages. Things created from its suggestions stay. */
export async function deleteConversation(storage: StorageAdapter, id: string): Promise<void> {
  await storage.transaction(async (tx) => {
    for (const message of await tx.findBy('aiMessages', 'conversationId', id)) {
      await tx.delete('aiMessages', message.id);
    }
    await tx.delete('aiConversations', id);
  });
}

export async function appendMessage(
  storage: StorageAdapter,
  input: {
    conversationId: string;
    role: AiMessage['role'];
    content: string;
    actions?: AiAction[];
    model?: string;
    error?: string | null;
  },
  now: Date,
): Promise<AiMessage> {
  return storage.transaction(async (tx) => {
    const conversation = await tx.get('aiConversations', input.conversationId);
    if (!conversation) throw new Error(`Conversation ${input.conversationId} not found`);
    const iso = now.toISOString();
    const message = aiMessageSchema.parse({
      id: newId(),
      conversationId: input.conversationId,
      role: input.role,
      content: input.content.slice(0, 200_000),
      actions: input.actions ?? [],
      model: input.model ?? '',
      error: input.error ?? null,
      createdAt: iso,
    });
    await tx.put('aiMessages', message);
    await tx.put('aiConversations', { ...conversation, updatedAt: iso });
    return message;
  });
}

export interface ChatTurn {
  role: 'user' | 'assistant';
  content: string;
}

/**
 * The part of a conversation that is sent with a new message: the most recent turns,
 * newest kept first, within a size budget. Failed answers and reasoning are left out.
 */
export function historyForRequest(
  messages: readonly AiMessage[],
  maxMessages: number,
  maxChars = 24_000,
): ChatTurn[] {
  const turns: ChatTurn[] = [];
  let used = 0;
  const ordered = [...messages].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  for (let index = ordered.length - 1; index >= 0 && turns.length < maxMessages; index -= 1) {
    const message = ordered[index]!;
    if (message.error && message.role === 'assistant') continue;
    const content = message.role === 'assistant' ? visibleAnswer(message.content) : message.content;
    if (!content) continue;
    if (used + content.length > maxChars && turns.length > 0) break;
    used += content.length;
    turns.unshift({ role: message.role, content });
  }
  return turns;
}

export async function addMemory(
  storage: StorageAdapter,
  text: string,
  now: Date,
): Promise<AiMemory> {
  const memory = aiMemorySchema.parse({ id: newId(), text, createdAt: now.toISOString() });
  await storage.put('aiMemories', memory);
  return memory;
}

export async function deleteMemory(storage: StorageAdapter, id: string): Promise<void> {
  await storage.delete('aiMemories', id);
}

// ── Summaries that need no AI at all ─────────────────────────────────────────

export interface PeriodSummary {
  from: string;
  to: string;
  /** Net XP earned in the period. */
  xp: number;
  /** Net XP by where it came from: quest, habit, focus, reading… */
  bySource: Record<string, number>;
  /** Days of the period on which something was earned. */
  activeDays: number;
}

/**
 * What was earned between two local days, inclusive — computed from the ledger alone.
 * A reversal counts against the source it reverses, on the day it happened.
 */
export function periodSummary(
  ledger: readonly XpTransaction[],
  from: string,
  to: string,
  timeZone: string,
): PeriodSummary {
  const byId = new Map(ledger.map((entry) => [entry.id, entry]));
  const bySource: Record<string, number> = {};
  const days = new Set<string>();
  let xp = 0;
  for (const entry of ledger) {
    const day = dayKey(new Date(entry.createdAt), timeZone);
    if (day < from || day > to) continue;
    const source =
      entry.sourceKind === 'reversal' && entry.reversesId
        ? (byId.get(entry.reversesId)?.sourceKind ?? 'reversal')
        : entry.sourceKind;
    bySource[source] = (bySource[source] ?? 0) + entry.amount;
    xp += entry.amount;
    if (entry.amount > 0) days.add(day);
  }
  return { from, to, xp, bySource, activeDays: days.size };
}
