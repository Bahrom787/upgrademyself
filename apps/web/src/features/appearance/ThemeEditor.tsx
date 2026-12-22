import {
  CUSTOM_THEME_COLORS,
  customThemeSchema,
  MAX_CUSTOM_THEMES,
  newId,
  type CustomTheme,
} from '@system/core';
import { Download, Pencil, Plus, Trash2, Upload } from 'lucide-react';
import { useRef, useState, type ChangeEvent, type CSSProperties, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { downloadText, useActions } from '@/data/actions';
import { useSettings } from '@/data/queries';
import { useUi } from '@/data/ui-store';
import {
  customToTheme,
  editableColors,
  resolveTheme,
  themeProblems,
  themeVars,
} from '@/theme/themes';
import { Button } from '@/ui/Button';
import { Dialog } from '@/ui/Dialog';
import { Field, Input } from '@/ui/Field';

const MAX_THEME_FILE_BYTES = 20 * 1024;
const newThemeId = (): string => `custom-${newId().slice(0, 8).toLowerCase()}`;

/** A small sample of the interface drawn with the draft's colours only. */
function Preview({ draft }: { draft: CustomTheme }) {
  const { t } = useTranslation();
  const theme = customToTheme(draft);
  return (
    <div
      className="rounded-xl p-4"
      style={{ ...(themeVars(theme) as CSSProperties), background: theme.tokens.bg }}
      data-testid="theme-preview"
      aria-hidden="true"
    >
      <div className="sys-window sys-window--marked p-4" style={{ color: theme.tokens.fg }}>
        <p className="font-display text-lg font-semibold">{t('themeEditor.sample.title')}</p>
        <p className="mt-1 text-sm" style={{ color: theme.tokens.muted }}>
          {t('themeEditor.sample.text')}
        </p>
        <div
          className="mt-3 h-2 overflow-hidden rounded-full"
          style={{ background: theme.tokens.line }}
        >
          <div
            className="h-full w-3/5 rounded-full"
            style={{
              background: `linear-gradient(90deg, ${theme.tokens.accent}, ${theme.tokens.primary})`,
            }}
          />
        </div>
        <span
          className="mt-3 inline-flex h-9 items-center px-3 text-sm font-semibold"
          style={{
            background: theme.tokens.primary,
            color: theme.tokens.onPrimary,
            borderRadius: `${draft.radius * 0.7}px`,
          }}
        >
          {t('themeEditor.sample.button')}
        </span>
      </div>
    </div>
  );
}

function EditorDialog({ initial, onClose }: { initial: CustomTheme; onClose: () => void }) {
  const { t } = useTranslation();
  const actions = useActions();
  const [draft, setDraft] = useState(initial);
  const problems = themeProblems(draft.colors);
  const nameMissing = draft.name.trim() === '';

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (nameMissing || problems.blocking) return;
    const theme = customThemeSchema.parse({ ...draft, name: draft.name.trim() });
    const saved = await actions.saveSettings((current) => ({
      themeId: theme.id,
      appearance: {
        ...current.appearance,
        customThemes: [
          ...current.appearance.customThemes.filter((item) => item.id !== theme.id),
          theme,
        ],
      },
    }));
    if (saved) onClose();
  };

  const slider = (
    key: 'radius' | 'glow' | 'blur',
    min: number,
    max: number,
    step: number,
    suffix: string,
  ) => (
    <label className="flex flex-col gap-1 text-sm text-muted" htmlFor={`theme-${key}`}>
      <span className="flex justify-between">
        {t(`themeEditor.${key}`)}
        <span className="tabular-nums">
          {key === 'glow' ? Math.round(draft.glow * 100) : draft[key]}
          {suffix}
        </span>
      </span>
      <input
        id={`theme-${key}`}
        type="range"
        min={min}
        max={max}
        step={step}
        className="h-6 w-full accent-[var(--sys-primary)]"
        value={draft[key]}
        onChange={(event) => setDraft({ ...draft, [key]: Number(event.target.value) })}
      />
    </label>
  );

  return (
    <Dialog
      open
      onOpenChange={(open) => !open && onClose()}
      title={t('themeEditor.title')}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button
            variant="primary"
            type="submit"
            form="theme-form"
            disabled={nameMissing || problems.blocking}
          >
            {t('themeEditor.save')}
          </Button>
        </>
      }
    >
      <form id="theme-form" onSubmit={(event) => void submit(event)} className="grid gap-4">
        <Field label={t('themeEditor.name')} htmlFor="theme-name">
          <Input
            id="theme-name"
            maxLength={40}
            value={draft.name}
            onChange={(event) => setDraft({ ...draft, name: event.target.value })}
          />
        </Field>
        <Preview draft={draft} />
        <div className="grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-4">
          {CUSTOM_THEME_COLORS.map((key) => (
            <div key={key} className="flex flex-col gap-1 text-sm text-muted">
              <label htmlFor={`theme-color-${key}`}>{t(`themeEditor.color.${key}`)}</label>
              <span className="flex items-center gap-2">
                <input
                  id={`theme-color-${key}`}
                  type="color"
                  className="h-10 w-12 cursor-pointer rounded border border-line bg-transparent p-0.5"
                  value={draft.colors[key]}
                  onChange={(event) =>
                    setDraft({ ...draft, colors: { ...draft.colors, [key]: event.target.value } })
                  }
                />
                <span className="text-xs uppercase tabular-nums">{draft.colors[key]}</span>
              </span>
            </div>
          ))}
        </div>
        <div className="grid gap-3 sm:grid-cols-3">
          {slider('radius', 0, 28, 1, ' px')}
          {slider('glow', 0, 1, 0.1, '%')}
          {slider('blur', 0, 30, 1, ' px')}
        </div>
        {(problems.blocking || problems.warnings.length > 0) && (
          <ul className="flex flex-col gap-1 text-sm" role="status" data-testid="theme-problems">
            {problems.blocking && (
              <li className="text-danger">{t('themeEditor.problem.blocking')}</li>
            )}
            {!problems.blocking &&
              problems.warnings.map((key) => (
                <li key={key} className="text-warn">
                  {t(`themeEditor.problem.${key}`)}
                </li>
              ))}
          </ul>
        )}
      </form>
    </Dialog>
  );
}

/** Own themes: make one from the current look, edit, share as a file, delete. */
export function CustomThemes() {
  const { t } = useTranslation();
  const settings = useSettings();
  const actions = useActions();
  const pushToast = useUi((state) => state.pushToast);
  const [editing, setEditing] = useState<CustomTheme | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const themes = settings.appearance.customThemes;
  const full = themes.length >= MAX_CUSTOM_THEMES;

  const startNew = () => {
    const base = resolveTheme(settings.themeId, themes);
    setEditing({
      id: newThemeId(),
      name: t('themeEditor.defaultName', { name: base.name }),
      colors: editableColors(base),
      glow: base.tokens.glow,
      blur: base.tokens.blur,
      radius: base.tokens.radius,
    });
  };

  const remove = (theme: CustomTheme) =>
    void actions.saveSettings((current) => ({
      // The look falls back to the default theme instead of an id that no longer exists.
      themeId: current.themeId === theme.id ? 'system-blue' : current.themeId,
      appearance: {
        ...current.appearance,
        customThemes: current.appearance.customThemes.filter((item) => item.id !== theme.id),
      },
    }));

  const importFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    const fail = () =>
      pushToast({
        kind: 'error',
        title: t('themeEditor.importFailed'),
        body: t('themeEditor.importFailedBody'),
      });
    if (file.size > MAX_THEME_FILE_BYTES) return fail();
    try {
      const raw = JSON.parse(await file.text()) as { format?: unknown; theme?: object };
      if (raw.format !== 'system-theme') return fail();
      // The file is someone else's data: a fresh id, and every value checked by the schema.
      const parsed = customThemeSchema.safeParse({ ...raw.theme, id: newThemeId() });
      if (!parsed.success) return fail();
      await actions.saveSettings((current) => ({
        appearance: {
          ...current.appearance,
          customThemes: [...current.appearance.customThemes, parsed.data],
        },
      }));
      pushToast({ kind: 'info', title: t('themeEditor.imported'), body: parsed.data.name });
    } catch {
      fail();
    }
  };

  const icon =
    'inline-flex h-10 w-10 items-center justify-center rounded-lg text-muted hover:bg-fg/5 hover:text-fg';
  return (
    <div className="mt-5 border-t border-line/60 pt-4">
      <h3 className="font-sans text-base font-medium">{t('themeEditor.own')}</h3>
      <p className="mt-1 text-sm text-muted">{t('themeEditor.ownHint')}</p>
      {themes.length > 0 && (
        <ul className="mt-3 flex flex-col divide-y divide-line/60" data-testid="custom-themes">
          {themes.map((theme) => (
            <li key={theme.id} className="flex items-center gap-1 py-1.5">
              <span
                className="h-5 w-5 shrink-0 rounded-full border border-line"
                style={{ background: theme.colors.primary }}
                aria-hidden="true"
              />
              <span className="ml-2 min-w-0 flex-1 break-words">{theme.name}</span>
              <button
                type="button"
                className={icon}
                aria-label={t('themeEditor.edit', { name: theme.name })}
                onClick={() => setEditing(theme)}
              >
                <Pencil className="h-4 w-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                className={icon}
                aria-label={t('themeEditor.export', { name: theme.name })}
                onClick={() =>
                  downloadText(
                    `system-theme-${theme.id.slice(7)}.json`,
                    JSON.stringify({ format: 'system-theme', version: 1, theme }, null, 2),
                    'application/json',
                  )
                }
              >
                <Download className="h-4 w-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                className={`${icon} hover:bg-danger/10 hover:text-danger`}
                aria-label={t('themeEditor.delete', { name: theme.name })}
                onClick={() => remove(theme)}
              >
                <Trash2 className="h-4 w-4" aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="mt-3 flex flex-wrap gap-2">
        <Button disabled={full} onClick={startNew}>
          <Plus className="h-4 w-4" aria-hidden="true" />
          {t('themeEditor.create')}
        </Button>
        <Button variant="ghost" disabled={full} onClick={() => fileInput.current?.click()}>
          <Upload className="h-4 w-4" aria-hidden="true" />
          {t('themeEditor.import')}
        </Button>
        <input
          ref={fileInput}
          type="file"
          accept="application/json,.json"
          className="sr-only"
          aria-label={t('themeEditor.import')}
          onChange={(event) => void importFile(event)}
        />
      </div>
      {editing && (
        <EditorDialog key={editing.id} initial={editing} onClose={() => setEditing(null)} />
      )}
    </div>
  );
}
