import { CircleAlert, Info, Sparkles, Check, X } from 'lucide-react';
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { useUi, type Toast, type ToastKind } from '@/data/ui-store';
import { cn } from './cn';

const ICONS: Record<ToastKind, typeof Info> = {
  reward: Sparkles,
  success: Check,
  info: Info,
  error: CircleAlert,
};

const TONES: Record<ToastKind, string> = {
  reward: 'text-primary',
  success: 'text-success',
  info: 'text-muted',
  error: 'text-danger',
};

function ToastItem({ toast }: { toast: Toast }) {
  const { t } = useTranslation();
  const dismiss = useUi((state) => state.dismissToast);
  const Icon = ICONS[toast.kind];

  useEffect(() => {
    const timer = window.setTimeout(() => dismiss(toast.id), toast.durationMs);
    return () => window.clearTimeout(timer);
  }, [toast.id, toast.durationMs, dismiss]);

  return (
    <li
      className="sys-window anim-rise pointer-events-auto flex items-start gap-3 bg-solid p-3 pr-2 shadow-lg shadow-black/30"
      data-testid="toast"
      data-kind={toast.kind}
    >
      <Icon className={cn('mt-0.5 h-5 w-5 shrink-0', TONES[toast.kind])} aria-hidden="true" />
      <div className="min-w-0 flex-1">
        <p className={cn('font-display text-sm font-semibold tracking-wide', TONES[toast.kind])}>
          {toast.title}
        </p>
        {toast.body && <p className="mt-0.5 break-words text-sm text-fg">{toast.body}</p>}
        {toast.action && (
          <button
            type="button"
            className="mt-1.5 text-sm font-medium text-primary underline-offset-4 hover:underline"
            onClick={() => {
              toast.action?.run();
              dismiss(toast.id);
            }}
          >
            {toast.action.label}
          </button>
        )}
      </div>
      <button
        type="button"
        className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-muted hover:bg-fg/5 hover:text-fg"
        aria-label={t('common.close')}
        onClick={() => dismiss(toast.id)}
      >
        <X className="h-4 w-4" aria-hidden="true" />
      </button>
    </li>
  );
}

export function Toasts() {
  const toasts = useUi((state) => state.toasts);
  return (
    <ol
      className="pointer-events-none fixed inset-x-3 bottom-[5.5rem] z-[60] flex flex-col gap-2 sm:inset-x-auto sm:right-5 sm:w-96 lg:bottom-5"
      aria-live="polite"
      aria-relevant="additions"
    >
      {toasts.map((toast) => (
        <ToastItem key={toast.id} toast={toast} />
      ))}
    </ol>
  );
}
