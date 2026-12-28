import { providerDraft, type AiProvider, type AiProviderKind } from '@system/core';
import { redact, type Notice } from '@system/core/ai-core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  AI_ERROR_KINDS,
  AiRequestError,
  findLocalServers,
  listModels,
  resolveModel,
  streamChat,
} from '../src/features/ai/client';
import ru from '../src/i18n/locales/ru.json';

let nextId = 0;
/** Every provider is new, so nothing learned about one answers for another. */
const provider = (kind: AiProviderKind, patch: Partial<AiProvider> = {}): AiProvider => ({
  ...providerDraft(kind),
  id: `p${(nextId += 1)}`,
  createdAt: '',
  updatedAt: '',
  ...patch,
});

interface Sent {
  url: string;
  headers: Record<string, string>;
  init: RequestInit;
  body: { messages: { role: string; content: string }[]; [key: string]: unknown } | null;
}

/** Stands in for the network: `answer` gets each request and returns what a server would. */
function network(answer: (sent: Sent) => Response | Promise<Response>): Sent[] {
  const requests: Sent[] = [];
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    const sent: Sent = {
      url,
      headers: init.headers as Record<string, string>,
      init,
      body: init.body ? (JSON.parse(init.body as string) as Sent['body']) : null,
    };
    requests.push(sent);
    return answer(sent);
  });
  return requests;
}
afterEach(() => vi.unstubAllGlobals());

const json = (data: unknown, status = 200): Response =>
  new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });

/** The text as a stream cut into pieces of `size` bytes, letters of several bytes included. */
const stream = (text: string, size = 1000): Response => {
  const bytes = new TextEncoder().encode(text);
  return new Response(
    new ReadableStream<Uint8Array>({
      start(controller) {
        for (let at = 0; at < bytes.length; at += size) {
          controller.enqueue(bytes.slice(at, at + size));
        }
        controller.close();
      },
    }),
    { headers: { 'Content-Type': 'text/event-stream' } },
  );
};
const event = (delta: object): string => `data: ${JSON.stringify({ choices: [{ delta }] })}\n\n`;
const DONE = 'data: [DONE]\n\n';

const chat = async (
  target: AiProvider,
  options: Partial<Parameters<typeof streamChat>[0]> = {},
): Promise<{ text: string; seen: string[]; notices: Notice[] }> => {
  const seen: string[] = [];
  const notices: Notice[] = [];
  const { text } = await streamChat({
    provider: target,
    apiKey: '',
    model: 'm',
    messages: [{ role: 'user', content: 'Привет' }],
    consent: false,
    signal: new AbortController().signal,
    onText: (soFar) => seen.push(soFar),
    onNotice: (notice) => notices.push(notice),
    ...options,
  });
  return { text, seen, notices };
};

const failure = (promise: Promise<unknown>): Promise<AiRequestError> =>
  promise.then(
    () => Promise.reject(new Error('expected a failure')),
    (error: unknown) => {
      expect(error).toBeInstanceOf(AiRequestError);
      return error as AiRequestError;
    },
  );

const LM_STUDIO = {
  list: { data: [{ id: 'llama' }, { id: 'qwen/qwen3-coder-30b' }, { id: 'embed' }] },
  details: {
    models: [
      {
        type: 'llm',
        key: 'llama',
        loaded_instances: [{ id: 'llama', config: { context_length: 4096 } }],
        max_context_length: 131072,
      },
      {
        type: 'llm',
        key: 'qwen/qwen3-coder-30b',
        loaded_instances: [],
        max_context_length: 262144,
      },
      { type: 'embedding', key: 'embed', loaded_instances: [], max_context_length: 2048 },
    ],
  },
};
const lmStudio = ({ url }: Sent): Response =>
  url.endsWith('/v1/models') && !url.endsWith('/api/v1/models')
    ? json(LM_STUDIO.list)
    : url.endsWith('/api/v1/models')
      ? json(LM_STUDIO.details)
      : stream(event({ content: 'ok' }) + DONE);

describe('AI client: answers', () => {
  it('puts a stream together however it is cut, and leaves the reasoning out', async () => {
    const text =
      ': keep-alive\n\n' +
      event({ reasoning_content: 'думаю' }) +
      event({ content: '<think>план</think>Привет' }) +
      'data: {broken json\n\n' +
      event({ content: ', ' }) +
      event({ content: 'мир' }) +
      DONE;
    for (const size of [1, 7, 20, 1000]) {
      network(() => stream(text, size));
      const answer = await chat(provider('custom'));
      expect(answer.text).toBe('Привет, мир');
      expect(answer.seen.at(-1)).toBe('Привет, мир');
    }
  });

  it('accepts an answer given in one piece', async () => {
    network(() => json({ choices: [{ message: { content: 'целиком' } }] }));
    expect((await chat(provider('custom'))).text).toBe('целиком');
  });

  it('sends what was saved for the provider, without cookies or the page address', async () => {
    const requests = network(() => stream(event({ content: 'ok' }) + DONE));
    await chat(provider('magnitude', { temperature: 0.3, maxTokens: 500 }), { model: 'qwen4' });
    expect(requests).toHaveLength(1);
    expect(requests[0]).toMatchObject({
      url: 'http://127.0.0.1:10100/inference/v1/chat/completions',
      body: { model: 'qwen4', temperature: 0.3, max_tokens: 500, stream: true },
      init: { credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store' },
    });
    expect(Object.keys(requests[0]!.headers).map((name) => name.toLowerCase())).not.toContain(
      'authorization',
    );
  });
});

describe('AI client: what may leave the device', () => {
  it('sends nothing to the internet without consent', async () => {
    const requests = network(() => stream(event({ content: 'ok' }) + DONE));
    const router = provider('openrouter', { model: 'qwen/qwen3-coder' });
    await failure(chat(router, { apiKey: 'test' }));
    expect(requests).toEqual([]);
    await chat(router, { apiKey: 'test', consent: true });
    expect(requests).toHaveLength(1);
  });

  it('masks what looks like a password, says so, and the preview can show the same', async () => {
    const requests = network(() => stream(event({ content: 'ok' }) + DONE));
    const content = 'Сменить пароль: Xk29_vv81Lq на роутере';
    const { notices } = await chat(provider('custom'), { messages: [{ role: 'user', content }] });
    expect(notices.map((notice) => notice.kind)).toEqual(['secrets-removed']);
    const sent = requests[0]!.body!.messages[0]!.content;
    expect(sent).not.toContain('Xk29_vv81Lq');
    expect(sent).toBe(redact(content).text);
  });
});

describe('AI client: models', () => {
  it('lists chat models with what the server says about them', async () => {
    network(lmStudio);
    const models = await listModels(provider('lmstudio'), '', new AbortController().signal);
    expect(models.map((model) => [model.id, model.loaded])).toEqual([
      ['llama', true],
      ['qwen/qwen3-coder-30b', false],
    ]);
  });

  it('takes the loaded model when none was chosen, and keeps to the chosen one', async () => {
    network(lmStudio);
    const { signal } = new AbortController();
    expect(await resolveModel(provider('lmstudio'), '', signal)).toMatchObject({
      model: 'llama',
      info: { context_loaded: 4096 },
    });
    const chosen = provider('lmstudio', { model: 'qwen/qwen3-coder-30b' });
    expect((await resolveModel(chosen, '', signal)).model).toBe('qwen/qwen3-coder-30b');
  });

  it('works without the list when a model was chosen, and does not ask an outside server', async () => {
    const requests = network(() => json({}, 500));
    const { signal } = new AbortController();
    expect(await resolveModel(provider('custom', { model: 'm' }), '', signal)).toEqual({
      model: 'm',
    });
    expect((await failure(resolveModel(provider('custom'), '', signal))).kind).toBe('server');
    requests.length = 0;
    const router = provider('openrouter', { model: 'm' });
    expect(await resolveModel(router, 'test', signal)).toEqual({ model: 'm' });
    expect(requests).toEqual([]);
  });

  it('leaves early messages out when they do not fit the loaded context, and says so', async () => {
    const requests = network(lmStudio);
    const target = provider('lmstudio');
    const { signal } = new AbortController();
    const messages = Array.from({ length: 12 }, (_, index) => ({
      role: index % 2 === 0 ? ('user' as const) : ('assistant' as const),
      content: `${index} ${'слово '.repeat(200)}`,
    }));
    messages.push({ role: 'user', content: 'Последний вопрос' });
    const { notices } = await chat(target, {
      ...(await resolveModel(target, '', signal)),
      messages: [{ role: 'system', content: 'Правила' }, ...messages],
    });
    expect(notices.map((notice) => notice.kind)).toEqual(['context-shortened']);
    const sent = requests.at(-1)!.body!.messages;
    expect(sent.length).toBeLessThan(14);
    expect(sent[0]?.content).toBe('Правила');
    expect(sent.at(-1)?.content).toBe('Последний вопрос');
    // The conversation itself is untouched.
    expect(messages).toHaveLength(13);
  });

  it('finds the local servers that answer', async () => {
    network((sent) => {
      if (sent.url.includes(':10100/')) return json({ data: [{ id: 'qwen4' }] });
      throw new TypeError('Failed to fetch');
    });
    expect(await findLocalServers()).toEqual(['magnitude']);
  });
});

describe('AI client: failures', () => {
  it('names the reason, and every reason has its text', async () => {
    const cases: [number, object, string][] = [
      [401, { error: { message: 'bad key' } }, 'unauthorized'],
      [404, { error: { code: 'model_not_found', message: 'no such model' } }, 'no-model'],
      [400, { error: { message: 'maximum context length is 4096 tokens' } }, 'context-overflow'],
      [418, { error: { message: 'teapot' } }, 'server'],
    ];
    for (const [status, body, kind] of cases) {
      network(() => json(body, status));
      expect((await failure(chat(provider('custom')))).kind, kind).toBe(kind);
    }
    network(() => {
      throw new TypeError('Failed to fetch');
    });
    expect(await failure(listModels(provider('custom'), '', new AbortController().signal))).toEqual(
      expect.objectContaining({ kind: 'unreachable', detail: '' }),
    );
    expect(Object.keys(ru.ai.error).sort()).toEqual([...AI_ERROR_KINDS].sort());
  });

  it('stops at once and keeps what had arrived', async () => {
    const controller = new AbortController();
    network(
      () =>
        new Response(
          new ReadableStream<Uint8Array>({
            start: (out) => out.enqueue(new TextEncoder().encode(event({ content: 'Начало' }))),
          }),
          { headers: { 'Content-Type': 'text/event-stream' } },
        ),
    );
    let partial = '';
    const error = await failure(
      chat(provider('custom'), {
        signal: controller.signal,
        onText: (soFar) => {
          partial = soFar;
          controller.abort();
        },
      }),
    );
    expect(error.kind).toBe('stopped');
    expect(partial).toBe('Начало');
  });
});
