import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { cn } from './cn';

type Variant = 'primary' | 'outline' | 'ghost' | 'danger';
type Size = 'sm' | 'md' | 'icon';

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
  children: ReactNode;
}

const VARIANTS: Record<Variant, string> = {
  primary:
    'bg-primary text-on-primary font-semibold hover:brightness-110 active:brightness-95 shadow-[0_0_calc(18px*var(--sys-glow))_color-mix(in_srgb,var(--sys-primary)_45%,transparent)]',
  outline: 'border border-line text-fg hover:border-primary hover:text-primary',
  ghost: 'text-muted hover:text-fg hover:bg-fg/5',
  danger: 'border border-danger/60 text-danger hover:bg-danger/10',
};

const SIZES: Record<Size, string> = {
  sm: 'h-9 px-3 text-sm gap-1.5',
  md: 'h-11 px-4 gap-2',
  icon: 'h-11 w-11 justify-center',
};

export function Button({
  variant = 'outline',
  size = 'md',
  className,
  type = 'button',
  children,
  ...rest
}: ButtonProps) {
  return (
    <button
      type={type}
      className={cn(
        'inline-flex shrink-0 items-center justify-center rounded-[calc(var(--sys-radius)*0.7)] transition-[color,background-color,border-color,filter] duration-150 select-none disabled:opacity-45 disabled:pointer-events-none',
        VARIANTS[variant],
        SIZES[size],
        className,
      )}
      {...rest}
    >
      {children}
    </button>
  );
}
