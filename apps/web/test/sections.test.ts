import { describe, expect, it } from 'vitest';
import { moveSection, orderedSections, SECTIONS } from '../src/app/sections';
import ru from '../src/i18n/locales/ru.json';
import { THEMES } from '../src/theme/themes';

describe('sections', () => {
  it('lists all 23 sections with unique ids and paths', () => {
    expect(SECTIONS).toHaveLength(23);
    expect(new Set(SECTIONS.map((section) => section.id)).size).toBe(23);
    expect(new Set(SECTIONS.map((section) => section.path)).size).toBe(23);
  });

  it('has a label for every section', () => {
    for (const section of SECTIONS) {
      expect((ru.nav as Record<string, string>)[section.id], section.id).toBeTruthy();
    }
  });

  it('applies a saved order, ignoring unknown ids and appending new sections', () => {
    const ordered = orderedSections(['settings', 'ghost', 'quests']).map((section) => section.id);
    expect(ordered.slice(0, 3)).toEqual(['settings', 'quests', 'dashboard']);
    expect(ordered).toHaveLength(23);
  });

  it('moves a section and stays within bounds', () => {
    const start = SECTIONS.map((section) => section.id);
    expect(moveSection([], 'profile', -1).slice(0, 2)).toEqual(['profile', 'dashboard']);
    expect(moveSection([], 'dashboard', -1)).toEqual(start);
    expect(moveSection([], 'settings', 1)).toEqual(start);
  });
});

/** WCAG contrast ratio between two #rrggbb colours. */
function contrast(a: string, b: string): number {
  const luminance = (hex: string): number => {
    const channels = [1, 3, 5].map(
      (index) => Number.parseInt(hex.slice(index, index + 2), 16) / 255,
    );
    const [r, g, bl] = channels.map((value) =>
      value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4,
    );
    return 0.2126 * r! + 0.7152 * g! + 0.0722 * bl!;
  };
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light! + 0.05) / (dark! + 0.05);
}

describe('themes', () => {
  it('ships the eleven presets with unique ids', () => {
    expect(THEMES).toHaveLength(11);
    expect(new Set(THEMES.map((theme) => theme.id)).size).toBe(11);
  });

  it('keeps text readable on the solid panel colour (WCAG AA)', () => {
    for (const { id, tokens } of THEMES) {
      expect(contrast(tokens.fg, tokens.panelSolid), `${id} fg`).toBeGreaterThanOrEqual(7);
      expect(contrast(tokens.muted, tokens.panelSolid), `${id} muted`).toBeGreaterThanOrEqual(4.5);
      expect(contrast(tokens.primary, tokens.panelSolid), `${id} primary`).toBeGreaterThanOrEqual(
        4.5,
      );
      expect(contrast(tokens.onPrimary, tokens.primary), `${id} onPrimary`).toBeGreaterThanOrEqual(
        4.5,
      );
      expect(contrast(tokens.danger, tokens.panelSolid), `${id} danger`).toBeGreaterThanOrEqual(
        4.5,
      );
    }
  });
});
