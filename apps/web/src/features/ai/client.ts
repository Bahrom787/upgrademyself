/**
 * Talking to an OpenAI-compatible server. The API key is kept in this browser's local
 * storage only — it is not part of the database or of backups — and it is sent to
 * nothing but the provider it belongs to. It is never logged.
 */
import {
  isLocalUrl,
  newStreamState,
  readCompletion,
  readModelList,
  readStreamChunk,
  type AiProvider,
  type ChatTurn,
} from '@system/core';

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

export type AiErrorKind = 'unreachable' | 'unauthorized' | 'no-model' | 'server' | 'stopped';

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

function headers(apiKey: string): HeadersInit {
  return {
    'Content-Type': 'application/json',
    ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}),
  };
}

const requestOptions = (signal: AbortSignal): RequestInit => ({
  signal,
  credentials: 'omit',
  referrerPolicy: 'no-referrer',
  cache: 'no-store',
});

async function failure(response: Response): Promise<AiRequestError> {
  if (response.status === 401 || response.status === 403) return new AiRequestError('unauthorized');
  let detail = '';
  try {
    const body = (await response.json()) as { error?: { message?: unknown } | string };
    const message = typeof body.error === 'string' ? body.error : body.error?.message;
    if (typeof message === 'string') detail = message.slice(0, 200);
  } catch {
    // The body is not JSON; the status code is all there is.
  }
  return new AiRequestError(
    response.status === 404 ? 'no-model' : 'server',
    detail || `HTTP ${response.status}`,
  );
}

/** Models the server offers. Used to check the connection too. */
export async function listModels(
  provider: AiProvider,
  apiKey: string,
  signal: AbortSignal,
): Promise<string[]> {
  let response: Response;
  try {
    response = await fetch(`${provider.baseUrl}/models`, {
      ...requestOptions(signal),
      headers: headers(apiKey),
    });
  } catch {
    throw new AiRequestError(signal.aborted ? 'stopped' : 'unreachable');
  }
  if (!response.ok) throw await failure(response);
  return readModelList(await response.json().catch(() => null));
}

/**
 * Sends a conversation and streams the answer. `onText` receives the whole text so far
 * each time more arrives. Resolves with the full answer.
 */
export async function streamChat(
  provider: AiProvider,
  apiKey: string,
  model: string,
  messages: readonly (({ role: 'system' } & { content: string }) | ChatTurn)[],
  signal: AbortSignal,
  onText: (text: string) => void,
): Promise<string> {
  let response: Response;
  try {
    response = await fetch(`${provider.baseUrl}/chat/completions`, {
      ...requestOptions(signal),
      method: 'POST',
      headers: headers(apiKey),
      body: JSON.stringify({
        model,
        messages,
        temperature: provider.temperature,
        max_tokens: provider.maxTokens,
        stream: true,
      }),
    });
  } catch {
    throw new AiRequestError(signal.aborted ? 'stopped' : 'unreachable');
  }
  if (!response.ok) throw await failure(response);

  // Some servers ignore `stream` and answer in one piece.
  if (!response.body || (response.headers.get('content-type') ?? '').includes('application/json')) {
    const text = readCompletion(await response.json().catch(() => null));
    onText(text);
    return text;
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  const state = newStreamState();
  let text = '';
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      const pieces = readStreamChunk(state, decoder.decode(value, { stream: true }));
      if (pieces.length > 0) {
        text += pieces.join('');
        onText(text);
      }
      if (state.done) break;
    }
  } catch {
    // Keep what arrived; the caller decides what to do with a partial answer.
    throw Object.assign(new AiRequestError(signal.aborted ? 'stopped' : 'unreachable'), {
      partial: text,
    });
  } finally {
    reader.cancel().catch(() => undefined);
  }
  return text;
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
