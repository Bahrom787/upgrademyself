/**
 * A small Markdown renderer that builds React elements directly. Nothing is ever inserted
 * as HTML, so text from notes cannot run scripts whatever it contains.
 * Supports headings, paragraphs, lists, task items, quotes, rules, fenced code,
 * `code`, **bold**, *italic*, [links](https://…) and [[wiki links]].
 */
import { Fragment, type ReactNode } from 'react';
import { cn } from './cn';

interface MarkdownProps {
  text: string;
  /** Called with the target title when a [[wiki link]] is activated. */
  onWikiLink?: (title: string) => void;
  /** Tells whether a note with this title exists (missing ones are shown dimmed). */
  hasNote?: (title: string) => boolean;
  className?: string;
}

const INLINE =
  /(`[^`\n]+`)|(\*\*[^*\n]+\*\*)|(\*[^*\n]+\*)|(\[\[[^\]\n]+\]\])|(\[[^\]\n]+\]\([^)\s]+\))/g;

function safeHref(value: string): string | null {
  return /^https?:\/\//i.test(value) ? value : null;
}

function inline(text: string, props: MarkdownProps, keyPrefix: string): ReactNode[] {
  const nodes: ReactNode[] = [];
  let cursor = 0;
  let index = 0;
  for (const match of text.matchAll(INLINE)) {
    const start = match.index;
    if (start > cursor) nodes.push(text.slice(cursor, start));
    const token = match[0];
    const key = `${keyPrefix}-${index}`;
    index += 1;
    if (match[1]) {
      nodes.push(
        <code key={key} className="rounded bg-deep/70 px-1 py-0.5 text-[0.9em]">
          {token.slice(1, -1)}
        </code>,
      );
    } else if (match[2]) {
      nodes.push(<strong key={key}>{token.slice(2, -2)}</strong>);
    } else if (match[3]) {
      nodes.push(<em key={key}>{token.slice(1, -1)}</em>);
    } else if (match[4]) {
      const [title = '', label] = token.slice(2, -2).split('|');
      const exists = props.hasNote?.(title.trim()) ?? true;
      nodes.push(
        <button
          key={key}
          type="button"
          className={cn(
            'underline decoration-dotted underline-offset-4',
            exists ? 'text-accent hover:text-primary' : 'text-muted',
          )}
          onClick={() => props.onWikiLink?.(title.trim())}
        >
          {(label ?? title).trim()}
        </button>,
      );
    } else {
      const parts = /^\[([^\]]+)\]\(([^)\s]+)\)$/.exec(token);
      const href = parts ? safeHref(parts[2] ?? '') : null;
      nodes.push(
        href ? (
          <a
            key={key}
            href={href}
            target="_blank"
            rel="noreferrer noopener"
            className="text-primary underline underline-offset-4"
          >
            {parts?.[1]}
          </a>
        ) : (
          token
        ),
      );
    }
    cursor = start + token.length;
  }
  if (cursor < text.length) nodes.push(text.slice(cursor));
  return nodes;
}

export function Markdown(props: MarkdownProps) {
  const lines = props.text.replace(/\r\n?/g, '\n').split('\n');
  const blocks: ReactNode[] = [];
  let index = 0;
  const key = (): string => `block-${blocks.length}`;

  while (index < lines.length) {
    const line = lines[index] ?? '';

    if (line.trim() === '') {
      index += 1;
      continue;
    }

    if (line.startsWith('```')) {
      const code: string[] = [];
      index += 1;
      while (index < lines.length && !(lines[index] ?? '').startsWith('```')) {
        code.push(lines[index] ?? '');
        index += 1;
      }
      index += 1;
      blocks.push(
        <pre key={key()} className="overflow-x-auto rounded-lg bg-deep/70 p-3 text-sm">
          <code>{code.join('\n')}</code>
        </pre>,
      );
      continue;
    }

    const heading = /^(#{1,4})\s+(.*)$/.exec(line);
    if (heading) {
      const level = (heading[1] ?? '#').length;
      const content = inline(heading[2] ?? '', props, key());
      const classes = ['text-xl', 'text-lg', 'text-base', 'text-base text-muted'][level - 1];
      blocks.push(
        level === 1 ? (
          <h3 key={key()} className={classes}>
            {content}
          </h3>
        ) : level === 2 ? (
          <h4 key={key()} className={classes}>
            {content}
          </h4>
        ) : (
          <h5 key={key()} className={classes}>
            {content}
          </h5>
        ),
      );
      index += 1;
      continue;
    }

    if (/^(-{3,}|\*{3,})$/.test(line.trim())) {
      blocks.push(<hr key={key()} className="border-line" />);
      index += 1;
      continue;
    }

    if (line.startsWith('>')) {
      const quote: string[] = [];
      while (index < lines.length && (lines[index] ?? '').startsWith('>')) {
        quote.push((lines[index] ?? '').replace(/^>\s?/, ''));
        index += 1;
      }
      blocks.push(
        <blockquote key={key()} className="border-l-2 border-accent/60 pl-3 text-muted">
          {inline(quote.join(' '), props, key())}
        </blockquote>,
      );
      continue;
    }

    const bullet = /^\s*[-*]\s+(.*)$/;
    const numbered = /^\s*\d+[.)]\s+(.*)$/;
    if (bullet.test(line) || numbered.test(line)) {
      const ordered = numbered.test(line);
      const pattern = ordered ? numbered : bullet;
      const items: string[] = [];
      while (index < lines.length && pattern.test(lines[index] ?? '')) {
        items.push(pattern.exec(lines[index] ?? '')?.[1] ?? '');
        index += 1;
      }
      const blockKey = key();
      const rendered = items.map((item, itemIndex) => {
        const task = /^\[( |x|X)\]\s+(.*)$/.exec(item);
        return (
          <li key={itemIndex} className={task ? 'flex list-none items-start gap-2' : undefined}>
            {task ? (
              <>
                <input
                  type="checkbox"
                  className="mt-1 h-4 w-4 shrink-0 accent-[var(--sys-primary)]"
                  checked={task[1] !== ' '}
                  readOnly
                  disabled
                />
                <span>{inline(task[2] ?? '', props, `${blockKey}-${itemIndex}`)}</span>
              </>
            ) : (
              inline(item, props, `${blockKey}-${itemIndex}`)
            )}
          </li>
        );
      });
      blocks.push(
        ordered ? (
          <ol key={blockKey} className="list-decimal space-y-1 pl-6">
            {rendered}
          </ol>
        ) : (
          <ul key={blockKey} className="list-disc space-y-1 pl-6">
            {rendered}
          </ul>
        ),
      );
      continue;
    }

    const paragraph: string[] = [];
    while (
      index < lines.length &&
      (lines[index] ?? '').trim() !== '' &&
      !/^(#{1,4}\s|>|```|\s*[-*]\s|\s*\d+[.)]\s)/.test(lines[index] ?? '')
    ) {
      paragraph.push(lines[index] ?? '');
      index += 1;
    }
    if (paragraph.length === 0) {
      // Whatever this line is, it must not stall the loop.
      paragraph.push(line);
      index += 1;
    }
    const blockKey = key();
    blocks.push(
      <p key={blockKey}>
        {paragraph.map((part, partIndex) => (
          <Fragment key={partIndex}>
            {partIndex > 0 && <br />}
            {inline(part, props, `${blockKey}-${partIndex}`)}
          </Fragment>
        ))}
      </p>,
    );
  }

  return (
    <div className={cn('flex flex-col gap-3 break-words leading-relaxed', props.className)}>
      {blocks}
    </div>
  );
}
