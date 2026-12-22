import { appSettingsSchema, SETTINGS_ID, type AppSettings } from './model';
import type { StorageAdapter, StorageTx } from './ports';
import { DEFAULT_XP_FORMULA, type XpFormula } from './progression/xp';
import { isValidTimeZone } from './time';

function systemTimeZone(): string {
  try {
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    return zone && isValidTimeZone(zone) ? zone : 'UTC';
  } catch {
    return 'UTC';
  }
}

export function defaultSettings(now: Date): AppSettings {
  return {
    id: SETTINGS_ID,
    onboardingCompleted: false,
    language: 'ru',
    timeZone: systemTimeZone(),
    themeId: 'system-blue',
    motion: 'full',
    sound: { enabled: true, volume: 0.4 },
    sidebar: { collapsed: false, order: [], hidden: [] },
    progression: {
      xpBase: DEFAULT_XP_FORMULA.base,
      xpExponent: DEFAULT_XP_FORMULA.exponent,
      skillPointsPerLevel: 1,
    },
    recovery: { active: false, startedAt: null, until: null, note: '' },
    journal: { lock: null },
    ai: {
      activeProviderId: null,
      context: ['profile', 'quests', 'goals', 'habits', 'schedule', 'skills'],
      historyMessages: 16,
      remoteConsent: false,
    },
    appearance: { customThemes: [], backdrop: 'interactive', dashboard: { order: [], hidden: [] } },
    updatedAt: now.toISOString(),
  };
}

/** Stored settings, or defaults when nothing has been saved yet. */
export async function getSettings(tx: StorageTx, now: Date = new Date()): Promise<AppSettings> {
  const stored = await tx.get('settings', SETTINGS_ID);
  // Settings saved by an older version get defaults for the fields added since.
  return stored ? { ...defaultSettings(now), ...stored } : defaultSettings(now);
}

export type SettingsPatch = Partial<Omit<AppSettings, 'id' | 'updatedAt'>>;

/**
 * Saves settings. Pass a function to derive the patch from the stored value inside the
 * transaction — this keeps rapid successive changes (e.g. reordering the menu) from
 * overwriting each other with stale data.
 */
export async function saveSettings(
  storage: StorageAdapter,
  patch: SettingsPatch | ((current: AppSettings) => SettingsPatch),
  now: Date,
): Promise<AppSettings> {
  return storage.transaction(async (tx) => {
    const current = await getSettings(tx, now);
    const next = appSettingsSchema.parse({
      ...current,
      ...(typeof patch === 'function' ? patch(current) : patch),
      id: SETTINGS_ID,
      updatedAt: now.toISOString(),
    });
    if (!isValidTimeZone(next.timeZone)) {
      throw new Error(`Unknown time zone: ${next.timeZone}`);
    }
    await tx.put('settings', next);
    return next;
  });
}

export function formulaFromSettings(settings: AppSettings): XpFormula {
  return { base: settings.progression.xpBase, exponent: settings.progression.xpExponent };
}
