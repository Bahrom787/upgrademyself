/**
 * Reading a streamed chat answer (Server-Sent Events, OpenAI format).
 * The stream comes from the network and is not trusted: broken lines are skipped.
 */

export interface StreamState {
  /** Bytes of an unfinished line carried over to the next chunk. */
  buffer: string;
  done: boolean;
}

export const newStreamState = (): StreamState => ({ buffer: '', done: false });

/**
 * Feeds one chunk of the stream and returns the text pieces it completed.
 * Reasoning deltas of "thinking" models are ignored — only the answer is kept.
 */
export function readStreamChunk(state: StreamState, chunk: string): string[] {
  const pieces: string[] = [];
  state.buffer += chunk;
  const lines = state.buffer.split(/\r?\n/);
  state.buffer = lines.pop() ?? '';
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed.startsWith('data:')) continue;
    const data = trimmed.slice(5).trim();
    if (data === '[DONE]') {
      state.done = true;
      continue;
    }
    try {
      const parsed = JSON.parse(data) as {
        choices?: { delta?: { content?: unknown }; message?: { content?: unknown } }[];
      };
      const choice = parsed.choices?.[0];
      const text = choice?.delta?.content ?? choice?.message?.content;
      if (typeof text === 'string' && text.length > 0) pieces.push(text);
    } catch {
      // A malformed event is dropped; the rest of the stream is still usable.
    }
  }
  return pieces;
}

/** Text of a non-streamed chat completion, or an empty string. */
export function readCompletion(payload: unknown): string {
  if (payload === null || typeof payload !== 'object') return '';
  const choices = (payload as { choices?: unknown }).choices;
  if (!Array.isArray(choices)) return '';
  const content = (choices[0] as { message?: { content?: unknown } } | undefined)?.message?.content;
  return typeof content === 'string' ? content : '';
}

/**
 * The part of an answer meant for reading: `<think>` blocks of reasoning models and the
 * machine-readable actions block are removed. An unfinished block is hidden to its end.
 */
export function visibleAnswer(raw: string): string {
  return raw
    .replace(/<think>[\s\S]*?(<\/think>|$)/gi, '')
    .replace(/```system-actions[\s\S]*?(```|$)/gi, '')
    .trim();
}
