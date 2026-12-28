/**
 * AI providers as the user saves them. How each one is spoken to is the business of the
 * shared library in `../ai-core`; its kinds include every kind listed here.
 */
import { aiProviderSchema, type AiProvider, type AiProviderKind } from '../model';
import type { StorageAdapter } from '../ports';
import { getSettings, saveSettings } from '../settings';
import { newId } from '../time';

export const PROVIDER_PRESETS: Readonly<
  Record<AiProviderKind, { name: string; baseUrl: string; needsKey: boolean }>
> = {
  lmstudio: { name: 'LM Studio', baseUrl: 'http://localhost:1234/v1', needsKey: false },
  magnitude: {
    name: 'Magnitude',
    baseUrl: 'http://127.0.0.1:10100/inference/v1',
    needsKey: false,
  },
  ollama: { name: 'Ollama', baseUrl: 'http://localhost:11434/v1', needsKey: false },
  openrouter: { name: 'OpenRouter', baseUrl: 'https://openrouter.ai/api/v1', needsKey: true },
  custom: { name: 'OpenAI-compatible', baseUrl: 'http://localhost:8080/v1', needsKey: false },
};

/** Model families tried first when the server offers several and none was chosen. */
export const PREFERRED_MODELS = [/qwen3?[-_ ]?coder/i, /qwen/i] as const;

export class ProviderUrlError extends Error {
  constructor(readonly reason: 'invalid' | 'insecure') {
    super(reason === 'invalid' ? 'Not a valid address' : 'Remote servers must use https');
    this.name = 'ProviderUrlError';
  }
}

/** True when the address points at this device — the data never leaves it. */
export function isLocalUrl(baseUrl: string): boolean {
  try {
    const { hostname } = new URL(baseUrl);
    return hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '[::1]';
  } catch {
    return false;
  }
}

/**
 * Normalises a provider address. Plain http is accepted only for this device:
 * anything that crosses the network has to be encrypted.
 */
export function cleanBaseUrl(baseUrl: string): string {
  let url: URL;
  try {
    url = new URL(baseUrl.trim());
  } catch {
    throw new ProviderUrlError('invalid');
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') throw new ProviderUrlError('invalid');
  if (url.username || url.password) throw new ProviderUrlError('invalid');
  if (url.protocol === 'http:' && !isLocalUrl(url.href)) throw new ProviderUrlError('insecure');
  return `${url.origin}${url.pathname.replace(/\/+$/, '')}`;
}

export interface ProviderDraft {
  kind: AiProviderKind;
  name: string;
  baseUrl: string;
  model: string;
  temperature: number;
  maxTokens: number;
}

export function providerDraft(kind: AiProviderKind): ProviderDraft {
  const preset = PROVIDER_PRESETS[kind];
  return {
    kind,
    name: preset.name,
    baseUrl: preset.baseUrl,
    model: '',
    temperature: 0.6,
    maxTokens: 2048,
  };
}

/** Creates or updates a provider. The first one saved becomes the active one. */
export async function saveProvider(
  storage: StorageAdapter,
  id: string | null,
  draft: ProviderDraft,
  now: Date,
): Promise<AiProvider> {
  const iso = now.toISOString();
  const current = id ? await storage.get('aiProviders', id) : undefined;
  const provider = aiProviderSchema.parse({
    ...draft,
    baseUrl: cleanBaseUrl(draft.baseUrl),
    id: current?.id ?? newId(),
    createdAt: current?.createdAt ?? iso,
    updatedAt: iso,
  });
  await storage.put('aiProviders', provider);
  const settings = await getSettings(storage);
  if (settings.ai.activeProviderId === null) {
    await saveSettings(
      storage,
      (latest) => ({ ai: { ...latest.ai, activeProviderId: provider.id } }),
      now,
    );
  }
  return provider;
}

export async function deleteProvider(
  storage: StorageAdapter,
  id: string,
  now: Date,
): Promise<void> {
  await storage.delete('aiProviders', id);
  const rest = await storage.getAll('aiProviders');
  await saveSettings(
    storage,
    (latest) =>
      latest.ai.activeProviderId === id
        ? { ai: { ...latest.ai, activeProviderId: rest[0]?.id ?? null } }
        : {},
    now,
  );
}

/**
 * The model to use: the chosen one if the server has it; else one that is already in memory
 * (another one could take minutes to load and push it out); a preferred family goes first.
 */
export function pickModel(
  provider: Pick<AiProvider, 'model'>,
  available: readonly string[],
  loaded: readonly string[] = [],
): string {
  if (provider.model && (available.length === 0 || available.includes(provider.model))) {
    return provider.model;
  }
  const ready = available.filter((model) => loaded.includes(model));
  const candidates = ready.length > 0 ? ready : available;
  for (const pattern of PREFERRED_MODELS) {
    const match = candidates.find((model) => pattern.test(model));
    if (match) return match;
  }
  return candidates[0] ?? provider.model;
}
