import { createServer, type IncomingMessage, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';

export interface RecordedRequest {
  method: string;
  path: string;
  authorization: string | null;
  body: string;
}

export interface FakeAiServer {
  /** Base address to put into the provider settings, ending in `/v1`. */
  baseUrl: string;
  requests: RecordedRequest[];
  /** What the next chat completions answer with. */
  answer: string;
  /** Delay between streamed pieces, ms. */
  delay: number;
  close: () => Promise<void>;
}

const read = (request: IncomingMessage): Promise<string> =>
  new Promise((resolve) => {
    let body = '';
    request.on('data', (chunk: Buffer) => (body += chunk.toString()));
    request.on('end', () => resolve(body));
  });

/**
 * A tiny OpenAI-compatible server on this machine — the same shape of API that LM Studio
 * and Ollama expose — so the tests exercise the real network path: CSP, CORS preflight,
 * streaming.
 */
export async function startFakeAiServer(): Promise<FakeAiServer> {
  const state: FakeAiServer = {
    baseUrl: '',
    requests: [],
    answer: 'ok',
    delay: 5,
    close: async () => undefined,
  };
  const server: Server = createServer((request, response) => {
    void (async () => {
      const cors = {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Headers': 'content-type, authorization',
        'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      };
      if (request.method === 'OPTIONS') {
        response.writeHead(204, cors).end();
        return;
      }
      const body = await read(request);
      state.requests.push({
        method: request.method ?? '',
        path: request.url ?? '',
        authorization: request.headers.authorization ?? null,
        body,
      });
      if (request.url === '/v1/models') {
        response
          .writeHead(200, { ...cors, 'Content-Type': 'application/json' })
          .end(JSON.stringify({ data: [{ id: 'tiny-llama' }, { id: 'qwen/qwen3-coder-30b' }] }));
        return;
      }
      // What LM Studio's own API adds: which model is loaded and with which context.
      if (request.url === '/api/v1/models') {
        response.writeHead(200, { ...cors, 'Content-Type': 'application/json' }).end(
          JSON.stringify({
            models: [
              {
                type: 'llm',
                key: 'tiny-llama',
                loaded_instances: [],
                max_context_length: 131072,
              },
              {
                type: 'llm',
                key: 'qwen/qwen3-coder-30b',
                loaded_instances: [
                  { id: 'qwen/qwen3-coder-30b', config: { context_length: 32768 } },
                ],
                max_context_length: 262144,
              },
            ],
          }),
        );
        return;
      }
      if (request.url === '/v1/chat/completions') {
        response.writeHead(200, { ...cors, 'Content-Type': 'text/event-stream' });
        // Cut the answer into small pieces, as a real model streams tokens.
        const pieces = state.answer.match(/[\s\S]{1,12}/g) ?? [];
        for (const piece of pieces) {
          if (response.destroyed) return;
          response.write(
            `data: ${JSON.stringify({ choices: [{ delta: { content: piece } }] })}\n\n`,
          );
          await new Promise((resolve) => setTimeout(resolve, state.delay));
        }
        response.end('data: [DONE]\n\n');
        return;
      }
      response.writeHead(404, cors).end();
    })();
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  state.baseUrl = `http://localhost:${port}/v1`;
  state.close = () =>
    new Promise((resolve) => {
      server.closeAllConnections();
      server.close(() => resolve());
    });
  return state;
}
