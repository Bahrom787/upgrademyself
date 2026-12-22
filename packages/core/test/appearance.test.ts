import { describe, expect, it } from 'vitest';
import { customThemeSchema, getSettings, saveSettings, type CustomTheme } from '../src';
import { freshProfile, T0 } from './helpers';

const theme: CustomTheme = {
  id: 'custom-night',
  name: 'Night',
  colors: {
    bg: '#070a14',
    panel: '#121a31',
    line: '#26345c',
    fg: '#e6ecff',
    muted: '#8e9bc2',
    primary: '#4cc2ff',
    accent: '#8b6cff',
  },
  glow: 1,
  blur: 14,
  radius: 14,
};

describe('appearance settings', () => {
  it('start empty and keep own themes, the backdrop and the Dashboard layout', async () => {
    const storage = await freshProfile();
    expect((await storage.transaction((tx) => getSettings(tx))).appearance).toEqual({
      customThemes: [],
      backdrop: 'interactive',
      dashboard: { order: [], hidden: [] },
    });
    const saved = await saveSettings(
      storage,
      (current) => ({
        themeId: theme.id,
        appearance: {
          ...current.appearance,
          customThemes: [theme],
          backdrop: 'off',
          dashboard: { order: ['stats', 'today'], hidden: ['recent'] },
        },
      }),
      T0,
    );
    expect(saved.appearance.customThemes[0]).toEqual(theme);
    expect(saved.appearance.dashboard.hidden).toEqual(['recent']);
  });

  it('accept only plain colours — a theme file is untrusted', () => {
    expect(customThemeSchema.safeParse(theme).success).toBe(true);
    for (const bad of [
      'red',
      '#fff',
      'url(https://example.com/x.png)',
      '#4cc2ff; background: url(https://example.com)',
      'var(--sys-bg)',
    ]) {
      const candidate = { ...theme, colors: { ...theme.colors, primary: bad } };
      expect(customThemeSchema.safeParse(candidate).success, bad).toBe(false);
    }
    expect(customThemeSchema.safeParse({ ...theme, id: 'system-blue' }).success).toBe(false);
    expect(customThemeSchema.safeParse({ ...theme, radius: 999 }).success).toBe(false);
  });

  it('refuse to save a broken theme and leave the settings untouched', async () => {
    const storage = await freshProfile();
    const broken = { ...theme, colors: { ...theme.colors, fg: 'expression(alert(1))' } };
    await expect(
      saveSettings(
        storage,
        (current) => ({ appearance: { ...current.appearance, customThemes: [broken] } }),
        T0,
      ),
    ).rejects.toThrow();
    expect((await storage.transaction((tx) => getSettings(tx))).appearance.customThemes).toEqual(
      [],
    );
  });
});
