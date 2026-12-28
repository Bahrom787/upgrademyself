/**
 * Talking to AI servers through the ecosystem's shared library (`@system/core/ai-core`).
 * The API key is kept in this browser's local storage only — it is not part of the
 * database or of backups — and it is sent to nothing but the provider it belongs to.
 * It is never logged.
 */
import { isLocalUrl, pickModel, type AiProvider, type ChatTurn } from '@system/core';
import {
  AiError,
  connection,
  fetchTransport,
  Gateway,
  type Connection,
  type ErrorCode,
  type ModelInfo,
  type Notice,
  type Stats,
} from '@system/core/ai-core';

const keyName = (providerId: string): string => `system.ai-key.${providerId}`;

export function getApiKey(providerId: string): string {
  try {
    return window.localStorage.getItem(keyName(providerId)) ?? '';
  } catch {
    return '';
  }
}

export function setApiKey(providerId: string, value: string): void {
  try {
    if (value) window.localStorage.setItem(keyName(providerId), value);
    else window.localStorage.removeItem(keyName(providerId));
  } catch {
    // Without storage the key simply is not remembered.
  }
}

/** What the page has words for. Everything else is shown as a server error with its text. */
export const AI_ERROR_KINDS = [
  'unreachable',
  'timeout',
  'interrupted',
  'unauthorized',
  'no-credits',
  'rate-limited',
  'no-model',
  'no-model-loaded',
  'out-of-memory',
  'context-overflow',
  'bad-address',
  'empty-response',
  'server',
  'stopped',
] as const;
export type AiErrorKind = (typeof AI_ERROR_KINDS)[number];

export class AiRequestError extends Error {
  constructor(
    readonly kind: AiErrorKind,
    /** Short detail from the server, already cut to a safe length. */
    readonly detail = '',
  ) {
    super(kind);
    this.name = 'AiRequestError';
  }
}

const RENAMED: Partial<Record<ErrorCode, AiErrorKind>> = {
  cancelled: 'stopped',
  'model-not-found': 'no-model',
  tls: 'unreachable',
};
/** For these the server's own words add something to ours. */
const WITH_DETAIL: readonly AiErrorKind[] = ['server', 'no-model', 'out-of-memory', 'rate-limited'];

function requestError(error: unknown): AiRequestError {
  if (error instanceof AiRequestError) return error;
  if (!(error instanceof AiError)) return new AiRequestError('server');
  const kind =
    RENAMED[error.code] ?? AI_ERROR_KINDS.find((known) => known === error.code) ?? 'server';
  return new AiRequestError(kind, WITH_DETAIL.includes(kind) ? error.detail.slice(0, 200) : '');
}

/** One for the whole page: it holds the queue of each server and the sizes it has learned. */
const gateway = new Gateway(
  fetchTransport((url, init) =>
    fetch(url, {
      ...init,
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      cache: 'no-store',
    }),
  ),
);

const connectionOf = (provider: AiProvider): Connection =>
  connection({
    kind: provider.kind,
    id: provider.id,
    name: provider.name,
    base_url: provider.baseUrl,
    model: provider.model,
    params: { temperature: provider.temperature, max_tokens: provider.maxTokens },
  });

/** Chat models the server offers, with what it says about them. Checks the connection too. */
export async function listModels(
  provider: AiProvider,
  apiKey: string,
  signal: AbortSignal,
): Promise<ModelInfo[]> {
  try {
    const models = await gateway.models(connectionOf(provider), apiKey, {
      model: provider.model,
      signal,
    });
    return models
      .filter((model) => model.id.length <= 200 && (model.embeddings !== true || model.text))
      .slice(0, 500);
  } catch (error) {
    throw requestError(error);
  }
}

/** The model for a provider that has none chosen: see `pickModel`. */
export const suggestModel = (models: readonly ModelInfo[]): string =>
  pickModel(
    { model: '' },
    models.map((model) => model.id),
    models.filter((model) => model.loaded).map((model) => model.id),
  );

/**
 * The model a message goes to and what is known about it. A local server is asked each time:
 * what is loaded, and with which context, changes there. An outside one is asked only when no
 * model was chosen.
 */
export async function resolveModel(
  provider: AiProvider,
  apiKey: string,
  signal: AbortSignal,
): Promise<{ model: string; info?: ModelInfo }> {
  if (provider.model && !isLocalProvider(provider)) return { model: provider.model };
  let models: ModelInfo[];
  try {
    models = await listModels(provider, apiKey, signal);
  } catch (error) {
    // The list is a help, not a condition: the chosen model may work without it.
    if (!provider.model || requestError(error).kind === 'stopped') throw error;
    return { model: provider.model };
  }
  const model = provider.model || suggestModel(models);
  if (!model) throw new AiRequestError('no-model');
  const info = models.find((item) => item.id === model);
  return { model, ...(info ? { info } : {}) };
}

export interface ChatOptions {
  provider: AiProvider;
  apiKey: string;
  model: string;
  info?: ModelInfo;
  messages: readonly (({ role: 'system' } & { content: string }) | ChatTurn)[];
  /** The user agreed to send data outside. Without it nothing leaves for the internet. */
  consent: boolean;
  signal: AbortSignal;
  /** Receives the whole answer so far each time more of it arrives, without the reasoning. */
  onText: (text: string) => void;
  onNotice?: (notice: Notice) => void;
}

/** Sends a conversation and streams the answer. */
export async function streamChat(options: ChatOptions): Promise<{ text: string; stats: Stats }> {
  const { provider, apiKey, model, info, messages, consent, signal, onText, onNotice } = options;
  let text = '';
  try {
    for await (const event of gateway.stream({
      connection: connectionOf(provider),
      key: apiKey,
      model,
      messages,
      consent,
      signal,
      ...(info ? { info } : {}),
    })) {
      if (event.kind === 'text') {
        text += event.text;
        onText(text);
      } else if (event.kind === 'notice') onNotice?.(event.data);
      else if (event.kind === 'done') return { text, stats: event.stats };
    }
  } catch (error) {
    throw requestError(error);
  }
  throw new AiRequestError('interrupted');
}

/** Local servers that answer at their usual addresses. Asked only when the user wants it. */
export async function findLocalServers(): Promise<string[]> {
  const found = await gateway.detectLocal();
  return found.map((item) => item.connection.kind);
}

/** Host shown to the user when data is about to leave the device. */
export function providerHost(provider: Pick<AiProvider, 'baseUrl'>): string {
  try {
    return new URL(provider.baseUrl).host;
  } catch {
    return provider.baseUrl;
  }
}

export const isLocalProvider = (provider: Pick<AiProvider, 'baseUrl'>): boolean =>
  isLocalUrl(provider.baseUrl);
