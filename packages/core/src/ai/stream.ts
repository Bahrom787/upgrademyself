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
