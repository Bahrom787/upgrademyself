import {
  BACKDROP_MODES,
  LANGUAGES,
  MOTION_MODES,
  parseSnapshot,
  xpRequiredForLevel,
  type Language,
  type Snapshot,
  type SnapshotSummary,
} from '@system/core';
import { Download, Maximize, Minimize, RotateCcw, Trash2, Upload } from 'lucide-react';
import { useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { useServices } from '@/app/services';
import { useActions } from '@/data/actions';
import { useBackupInfo } from '@/data/backup-reminder';
import { formatDateTime, formatNumber } from '@/data/format';
import { useSettings } from '@/data/queries';
import { useUi } from '@/data/ui-store';
import { LANGUAGE_NAMES } from '@/i18n';
import { Button } from '@/ui/Button';
import { Dialog } from '@/ui/Dialog';
import { Field, Input, Select } from '@/ui/Field';
import { PageHeader, Panel, PanelTitle } from '@/ui/Panel';
import {
  fullscreenSupported,
  toggleFullscreen,
  useFullscreen,
} from '@/features/appearance/fullscreen';
import { CustomThemes } from '@/features/appearance/ThemeEditor';
import { customToTheme } from '@/theme/themes';
import { AppPanel } from './AppPanel';
import { ThemePicker } from './ThemePicker';

const MAX_BACKUP_BYTES = 50 * 1024 * 1024;

function timeZones(current: string): string[] {
  const supported =
    typeof Intl.supportedValuesOf === 'function' ? Intl.supportedValuesOf('timeZone') : [];
  return [...new Set([current, 'UTC', ...supported])];
}

function ProgressionForm() {
  const { t, i18n } = useTranslation();
  const settings = useSettings();
  const actions = useActions();
  const pushToast = useUi((state) => state.pushToast);
  const [base, setBase] = useState(String(settings.progression.xpBase));
  const [exponent, setExponent] = useState(String(settings.progression.xpExponent));
  const [points, setPoints] = useState(String(settings.progression.skillPointsPerLevel));

  const parsed = {
    xpBase: Number(base),
    xpExponent: Number(exponent),
    skillPointsPerLevel: Number(points),
  };
  const valid =
    parsed.xpBase >= 1 &&
    parsed.xpBase <= 1_000_000 &&
    parsed.xpExponent >= 0 &&
    parsed.xpExponent <= 3 &&
    Number.isInteger(parsed.skillPointsPerLevel) &&
    parsed.skillPointsPerLevel >= 0 &&
    parsed.skillPointsPerLevel <= 100;

  const preview = valid
    ? [1, 2, 5, 10, 20].map((level) => ({
        level,
        xp: xpRequiredForLevel(level, { base: parsed.xpBase, exponent: parsed.xpExponent }),
      }))
    : [];

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!valid) return;
    const saved = await actions.saveSettings({ progression: parsed });
    if (saved) pushToast({ kind: 'success', title: t('settings.saved'), durationMs: 3000 });
  };

  const reset = () => {
    setBase('1000');
    setExponent('1.35');
    setPoints('1');
  };

  return (
    <form onSubmit={(event) => void submit(event)} className="grid gap-4">
      <p className="max-w-[70ch] text-sm text-muted">{t('settings.progression.hint')}</p>
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label={t('settings.progression.base')} htmlFor="xp-base">
          <Input
            id="xp-base"
            type="number"
            min={1}
            max={1000000}
            step="any"
            value={base}
            onChange={(event) => setBase(event.target.value)}
          />
        </Field>
        <Field label={t('settings.progression.exponent')} htmlFor="xp-exponent">
          <Input
            id="xp-exponent"
            type="number"
            min={0}
            max={3}
            step="0.05"
            value={exponent}
            onChange={(event) => setExponent(event.target.value)}
          />
        </Field>
        <Field label={t('settings.progression.skillPoints')} htmlFor="xp-points">
          <Input
            id="xp-points"
            type="number"
            min={0}
            max={100}
            step={1}
            value={points}
            onChange={(event) => setPoints(event.target.value)}
          />
        </Field>
      </div>
      {valid ? (
        <table className="w-full max-w-md text-sm">
          <caption className="mb-1 text-left text-muted">
            {t('settings.progression.preview')}
          </caption>
          <tbody>
            {preview.map((row) => (
              <tr key={row.level} className="border-b border-line/50">
                <th scope="row" className="py-1.5 text-left font-normal">
                  {row.level} → {row.level + 1}
                </th>
                <td className="py-1.5 text-right font-display tabular-nums">
                  {formatNumber(row.xp, i18n.language as Language)} XP
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <p className="text-sm text-danger" role="alert">
          {t('settings.progression.invalid')}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button variant="primary" type="submit" disabled={!valid}>
          {t('common.save')}
        </Button>
        <Button variant="ghost" onClick={reset}>
          <RotateCcw className="h-4 w-4" aria-hidden="true" />
          {t('settings.progression.reset')}
        </Button>
      </div>
    </form>
  );
}

function DataPanel() {
  const { t, i18n } = useTranslation();
  const actions = useActions();
  const settings = useSettings();
  const lastBackupAt = useBackupInfo((state) => state.lastBackupAt);
  const { storageKind } = useServices();
  const fileInput = useRef<HTMLInputElement>(null);
  const [pending, setPending] = useState<{ snapshot: Snapshot; summary: SnapshotSummary } | null>(
    null,
  );
  const [importError, setImportError] = useState<string | null>(null);
  const [wipeOpen, setWipeOpen] = useState(false);
  const [wipeConfirmed, setWipeConfirmed] = useState(false);

  const onFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    setImportError(null);
    if (!file) return;
    if (file.size > MAX_BACKUP_BYTES) {
      setImportError(t('settings.data.error.tooLarge'));
      return;
    }
    let raw: unknown;
    try {
      raw = JSON.parse(await file.text());
    } catch {
      setImportError(t('settings.data.error.not-a-snapshot'));
      return;
    }
    const parsed = await parseSnapshot(raw);
    if (parsed.ok) setPending({ snapshot: parsed.snapshot, summary: parsed.summary });
    else setImportError(t(`settings.data.error.${parsed.error}`));
  };

  return (
    <>
      <p className="max-w-[70ch] text-sm text-muted">
        {t(storageKind === 'indexeddb' ? 'settings.data.hint' : 'storage.memoryWarning')}
      </p>
      <p className="mt-2 text-sm text-muted" data-testid="last-backup">
        {lastBackupAt
          ? t('settings.data.lastBackup', {
              date: formatDateTime(lastBackupAt, i18n.language as Language, settings.timeZone),
            })
          : t('settings.data.noBackup')}
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button onClick={() => void actions.exportData()}>
          <Download className="h-4 w-4" aria-hidden="true" />
          {t('settings.data.export')}
        </Button>
        <Button onClick={() => fileInput.current?.click()}>
          <Upload className="h-4 w-4" aria-hidden="true" />
          {t('settings.data.import')}
        </Button>
        <input
          ref={fileInput}
          type="file"
          accept="application/json,.json"
          className="sr-only"
          tabIndex={-1}
          aria-label={t('settings.data.import')}
          data-testid="import-file"
          onChange={(event) => void onFile(event)}
        />
        <Button
          variant="danger"
          onClick={() => {
            setWipeConfirmed(false);
            setWipeOpen(true);
          }}
        >
          <Trash2 className="h-4 w-4" aria-hidden="true" />
          {t('settings.data.wipe')}
        </Button>
      </div>
      {importError && (
        <p className="mt-3 text-sm text-danger" role="alert">
          {importError}
        </p>
      )}

      <Dialog
        open={pending !== null}
        onOpenChange={(open) => !open && setPending(null)}
        title={t('settings.data.importConfirm.title')}
        description={t('settings.data.importConfirm.body')}
        size="sm"
        footer={
          <>
            <Button variant="ghost" onClick={() => setPending(null)}>
              {t('common.cancel')}
            </Button>
            <Button
              variant="primary"
              onClick={() => {
                const snapshot = pending?.snapshot;
                setPending(null);
                if (snapshot) void actions.importData(snapshot);
              }}
            >
              {t('settings.data.importConfirm.action')}
            </Button>
          </>
        }
      >
        {pending && (
          <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 text-sm">
            {(
              [
                ['quests', pending.summary.quests],
                ['completions', pending.summary.questCompletions],
                ['xp', pending.summary.xpTransactions],
                ['classes', pending.summary.classes],
              ] as const
            ).map(([key, count]) => (
              <div key={key} className="contents">
                <dt className="text-muted">{t(`settings.data.summary.${key}`)}</dt>
                <dd className="text-right tabular-nums">{count}</dd>
              </div>
            ))}
            <div className="contents">
              <dt className="text-muted">{t('settings.data.summary.exportedAt')}</dt>
              <dd className="text-right">{pending.snapshot.exportedAt.slice(0, 10)}</dd>
            </div>
          </dl>
        )}
      </Dialog>

      <Dialog
        open={wipeOpen}
        onOpenChange={setWipeOpen}
        title={t('settings.data.wipeConfirm.title')}
        description={t('settings.data.wipeConfirm.body')}
        size="sm"
        footer={
          <>
            <Button variant="ghost" onClick={() => setWipeOpen(false)}>
              {t('common.cancel')}
            </Button>
            <Button
              variant="danger"
              disabled={!wipeConfirmed}
              onClick={() => {
                setWipeOpen(false);
                void actions.wipeAllData();
              }}
            >
              {t('settings.data.wipeConfirm.action')}
            </Button>
          </>
        }
      >
        <label className="flex cursor-pointer items-start gap-2">
          <input
            type="checkbox"
            className="mt-1 h-4 w-4 shrink-0 accent-[var(--sys-danger)]"
            checked={wipeConfirmed}
            onChange={(event) => setWipeConfirmed(event.target.checked)}
          />
          <span>{t('settings.data.wipeConfirm.check')}</span>
        </label>
      </Dialog>
    </>
  );
}

export function SettingsPage() {
  const { t } = useTranslation();
  const settings = useSettings();
  const actions = useActions();
  const fullscreen = useFullscreen();
  const zones = useMemo(() => timeZones(settings.timeZone), [settings.timeZone]);

  return (
    <div className="flex flex-col gap-4">
      <PageHeader title={t('nav.settings')} lead={t('settings.lead')} />

      <Panel className="p-5">
        <PanelTitle>{t('settings.general')}</PanelTitle>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t('settings.language')} htmlFor="settings-language">
            <Select
              id="settings-language"
              value={settings.language}
              onChange={(event) =>
                void actions.saveSettings({ language: event.target.value as Language })
              }
            >
              {LANGUAGES.map((language) => (
                <option key={language} value={language}>
                  {LANGUAGE_NAMES[language]}
                </option>
              ))}
            </Select>
          </Field>
          <Field
            label={t('settings.timeZone')}
            htmlFor="settings-timezone"
            hint={t('settings.timeZoneHint')}
          >
            <Select
              id="settings-timezone"
              value={settings.timeZone}
              onChange={(event) => void actions.saveSettings({ timeZone: event.target.value })}
            >
              {zones.map((zone) => (
                <option key={zone} value={zone}>
                  {zone}
                </option>
              ))}
            </Select>
          </Field>
        </div>
      </Panel>

      <Panel className="p-5">
        <PanelTitle>{t('settings.theme')}</PanelTitle>
        <ThemePicker
          value={settings.themeId}
          onChange={(themeId) => void actions.saveSettings({ themeId })}
          extra={settings.appearance.customThemes.map(customToTheme)}
        />
        <CustomThemes />
      </Panel>

      <Panel className="p-5">
        <PanelTitle>{t('settings.motionAndSound')}</PanelTitle>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field
            label={t('settings.motion.label')}
            htmlFor="settings-motion"
            hint={t('settings.motion.hint')}
          >
            <Select
              id="settings-motion"
              value={settings.motion}
              onChange={(event) =>
                void actions.saveSettings({ motion: event.target.value as typeof settings.motion })
              }
            >
              {MOTION_MODES.map((mode) => (
                <option key={mode} value={mode}>
                  {t(`settings.motion.${mode}`)}
                </option>
              ))}
            </Select>
          </Field>
          <Field
            label={t('settings.backdrop.label')}
            htmlFor="settings-backdrop"
            hint={t('settings.backdrop.hint')}
          >
            <Select
              id="settings-backdrop"
              value={settings.appearance.backdrop}
              onChange={(event) => {
                // Read now: by the time the save runs, React has put the old value back.
                const backdrop = event.target.value as (typeof BACKDROP_MODES)[number];
                void actions.saveSettings((current) => ({
                  appearance: { ...current.appearance, backdrop },
                }));
              }}
            >
              {BACKDROP_MODES.map((mode) => (
                <option key={mode} value={mode}>
                  {t(`settings.backdrop.${mode}`)}
                </option>
              ))}
            </Select>
          </Field>
          <div className="flex flex-col gap-3">
            <label className="flex min-h-11 cursor-pointer items-center gap-3">
              <input
                type="checkbox"
                className="h-5 w-5 accent-[var(--sys-primary)]"
                checked={settings.sound.enabled}
                onChange={(event) =>
                  void actions.saveSettings((current) => ({
                    sound: { ...current.sound, enabled: event.target.checked },
                  }))
                }
              />
              <span>{t('settings.sound.enabled')}</span>
            </label>
            <label className="flex flex-col gap-1.5 text-sm text-muted" htmlFor="settings-volume">
              {t('settings.sound.volume')}
              <input
                id="settings-volume"
                type="range"
                min={0}
                max={1}
                step={0.05}
                className="h-6 w-full max-w-xs accent-[var(--sys-primary)]"
                disabled={!settings.sound.enabled}
                value={settings.sound.volume}
                onChange={(event) =>
                  void actions.saveSettings((current) => ({
                    sound: { ...current.sound, volume: Number(event.target.value) },
                  }))
                }
              />
            </label>
          </div>
          {fullscreenSupported() && (
            <div>
              <Button onClick={() => void toggleFullscreen()}>
                {fullscreen ? (
                  <Minimize className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Maximize className="h-4 w-4" aria-hidden="true" />
                )}
                {t(fullscreen ? 'settings.fullscreen.exit' : 'settings.fullscreen.enter')}
              </Button>
              <p className="mt-1.5 text-sm text-muted">{t('settings.fullscreen.hint')}</p>
            </div>
          )}
        </div>
      </Panel>

      <Panel className="p-5">
        <PanelTitle>{t('settings.progression.title')}</PanelTitle>
        <ProgressionForm />
      </Panel>

      <AppPanel />

      <Panel className="p-5">
        <PanelTitle>{t('settings.data.title')}</PanelTitle>
        <DataPanel />
      </Panel>

      <p className="text-sm text-muted">SYSTEM — Personal Evolution · v{__APP_VERSION__}</p>
    </div>
  );
}
