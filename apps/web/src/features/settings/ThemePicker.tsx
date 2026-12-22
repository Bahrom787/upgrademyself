import { Check } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { THEMES, type Theme } from '@/theme/themes';
import { cn } from '@/ui/cn';

export function ThemePicker({
  value,
  onChange,
  extra = [],
}: {
  value: string;
  onChange: (id: string) => void;
  /** The person's own themes, shown after the built-in ones. */
  extra?: readonly Theme[];
}) {
  const { t } = useTranslation();
  return (
    <div
      className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-4"
      role="radiogroup"
      aria-label={t('settings.theme')}
    >
      {[...THEMES, ...extra].map((theme) => {
        const { tokens } = theme;
        const selected = theme.id === value;
        return (
          <button
            key={theme.id}
            type="button"
            role="radio"
            aria-checked={selected}
            onClick={() => onChange(theme.id)}
            className={cn(
              'relative overflow-hidden rounded-xl border-2 p-3 text-left transition-colors',
              selected ? 'border-primary' : 'border-line hover:border-muted',
            )}
            style={{ background: tokens.bg, color: tokens.fg }}
          >
            <span className="flex gap-1.5" aria-hidden="true">
              <span className="h-5 w-5 rounded-full" style={{ background: tokens.primary }} />
              <span className="h-5 w-5 rounded-full" style={{ background: tokens.accent }} />
              <span
                className="h-5 w-5 rounded-full border"
                style={{ background: tokens.panelSolid, borderColor: tokens.line }}
              />
            </span>
            <span className="mt-2 block truncate text-sm font-medium">{theme.name}</span>
            {selected && (
              <Check
                className="absolute right-2 top-2 h-4 w-4"
                style={{ color: tokens.primary }}
                aria-hidden="true"
              />
            )}
          </button>
        );
      })}
    </div>
  );
}
