import type {
  InputHTMLAttributes,
  ReactNode,
  SelectHTMLAttributes,
  TextareaHTMLAttributes,
} from 'react';
import { cn } from './cn';

const control =
  'w-full min-w-0 rounded-[calc(var(--sys-radius)*0.7)] border border-line bg-deep/60 px-3 text-fg placeholder:text-muted/70 transition-colors hover:border-muted focus:border-primary focus:outline-none focus-visible:outline-none focus:ring-2 focus:ring-primary/30 aria-[invalid=true]:border-danger';

export function Field({
  label,
  hint,
  error,
  htmlFor,
  className,
  children,
}: {
  label: string;
  hint?: string;
  error?: string;
  htmlFor: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className={cn('flex min-w-0 flex-col gap-1.5', className)}>
      <label htmlFor={htmlFor} className="text-sm text-muted">
        {label}
      </label>
      {children}
      {error ? (
        <p className="text-sm text-danger" role="alert">
          {error}
        </p>
      ) : (
        hint && <p className="text-sm text-muted">{hint}</p>
      )}
    </div>
  );
}

export function Input({ className, ...rest }: InputHTMLAttributes<HTMLInputElement>) {
  return <input className={cn(control, 'h-11', className)} {...rest} />;
}

export function Textarea({ className, ...rest }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea className={cn(control, 'min-h-20 resize-y py-2.5', className)} {...rest} />;
}

export function Select({ className, children, ...rest }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select className={cn(control, 'h-11 pr-8', className)} {...rest}>
      {children}
    </select>
  );
}

export function Chip({
  children,
  tone = 'neutral',
  className,
}: {
  children: ReactNode;
  tone?: 'neutral' | 'primary' | 'accent' | 'success' | 'warn' | 'danger';
  className?: string;
}) {
  const tones = {
    neutral: 'border-line text-muted',
    primary: 'border-primary/50 text-primary',
    accent: 'border-accent/50 text-accent',
    success: 'border-success/50 text-success',
    warn: 'border-warn/50 text-warn',
    danger: 'border-danger/50 text-danger',
  } as const;
  return (
    <span
      className={cn(
        'inline-flex h-6 items-center gap-1 whitespace-nowrap rounded-full border px-2 text-xs',
        tones[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}
