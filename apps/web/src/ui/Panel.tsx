import type { HTMLAttributes, ReactNode } from 'react';
import { cn } from './cn';

interface PanelProps extends HTMLAttributes<HTMLElement> {
  /** Corner brackets: reserved for the primary surface of a screen. */
  marked?: boolean;
  as?: 'section' | 'div' | 'article' | 'li';
  children: ReactNode;
}

export function Panel({ marked, as: Tag = 'section', className, children, ...rest }: PanelProps) {
  return (
    <Tag className={cn('sys-window', marked && 'sys-window--marked', className)} {...rest}>
      {children}
    </Tag>
  );
}

export function PanelTitle({ children, aside }: { children: ReactNode; aside?: ReactNode }) {
  return (
    <div className="mb-3 flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
      <h2 className="text-base text-fg">{children}</h2>
      {aside}
    </div>
  );
}

export function PageHeader({
  title,
  lead,
  actions,
}: {
  title: string;
  lead?: string;
  actions?: ReactNode;
}) {
  return (
    <header className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        <h1 className="text-2xl sm:text-[1.75rem]">{title}</h1>
        {lead && <p className="mt-1 max-w-[62ch] text-muted">{lead}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}

export function EmptyState({
  title,
  hint,
  action,
}: {
  title: string;
  hint?: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center gap-3 px-4 py-10 text-center">
      <svg viewBox="0 0 48 48" className="h-12 w-12 text-line" aria-hidden="true">
        <path
          d="M24 4 41.3 14v20L24 44 6.7 34V14Z"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeDasharray="4 4"
        />
      </svg>
      <p className="font-display text-lg">{title}</p>
      {hint && <p className="max-w-[46ch] text-muted">{hint}</p>}
      {action}
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn('anim-pulse rounded-[var(--sys-radius)] bg-line/40', className)} />;
}
