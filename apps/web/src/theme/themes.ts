export interface ThemeTokens {
  bg: string;
  bgDeep: string;
  panel: string;
  panelSolid: string;
  line: string;
  fg: string;
  muted: string;
  primary: string;
  accent: string;
  onPrimary: string;
  success: string;
  warn: string;
  danger: string;
  /** 0…1: strength of glows and backdrop light. */
  glow: number;
  /** Backdrop blur of glass panels, px. */
  blur: number;
  radius: number;
  scheme: 'dark' | 'light';
}

export interface Theme {
  id: string;
  name: string;
  tokens: ThemeTokens;
}

const dark = {
  success: '#5ee6b0',
  warn: '#ffc46b',
  danger: '#ff6b81',
  glow: 1,
  blur: 14,
  radius: 14,
  scheme: 'dark',
} as const;

export const THEMES: readonly Theme[] = [
  {
    id: 'system-blue',
    name: 'System Blue',
    tokens: {
      ...dark,
      bg: '#070a14',
      bgDeep: '#04060d',
      panel: 'rgb(20 28 52 / 0.62)',
      panelSolid: '#121a31',
      line: '#26345c',
      fg: '#e6ecff',
      muted: '#8e9bc2',
      primary: '#4cc2ff',
      accent: '#8b6cff',
      onPrimary: '#04121d',
    },
  },
  {
    id: 'shadow-purple',
    name: 'Shadow Purple',
    tokens: {
      ...dark,
      bg: '#0b0716',
      bgDeep: '#06040d',
      panel: 'rgb(32 22 58 / 0.62)',
      panelSolid: '#1a1233',
      line: '#3a2a66',
      fg: '#efe9ff',
      muted: '#a497cc',
      primary: '#b18cff',
      accent: '#5f8dff',
      onPrimary: '#12082b',
    },
  },
  {
    id: 'obsidian-black',
    name: 'Obsidian Black',
    tokens: {
      ...dark,
      bg: '#08090b',
      bgDeep: '#000000',
      panel: 'rgb(22 24 28 / 0.72)',
      panelSolid: '#14161a',
      line: '#2b2f37',
      fg: '#eef0f4',
      muted: '#9299a6',
      primary: '#9fd4ff',
      accent: '#c7b8ff',
      onPrimary: '#06121c',
      glow: 0.5,
    },
  },
  {
    id: 'royal-gold',
    name: 'Royal Gold',
    tokens: {
      ...dark,
      bg: '#0d0b08',
      bgDeep: '#070604',
      panel: 'rgb(40 33 20 / 0.6)',
      panelSolid: '#211b10',
      line: '#4d3f22',
      fg: '#fbf3e0',
      muted: '#b9a981',
      primary: '#f2c14e',
      accent: '#e8824a',
      onPrimary: '#201603',
    },
  },
  {
    id: 'matrix-green',
    name: 'Matrix Green',
    tokens: {
      ...dark,
      bg: '#050b08',
      bgDeep: '#020503',
      panel: 'rgb(12 34 24 / 0.6)',
      panelSolid: '#0c2117',
      line: '#1d4a34',
      fg: '#e3ffee',
      muted: '#86b89c',
      primary: '#4dff9d',
      accent: '#35d6c3',
      onPrimary: '#02170c',
    },
  },
  {
    id: 'crimson',
    name: 'Crimson',
    tokens: {
      ...dark,
      bg: '#100709',
      bgDeep: '#080304',
      panel: 'rgb(48 18 24 / 0.6)',
      panelSolid: '#27101a',
      line: '#5a2431',
      fg: '#ffecef',
      muted: '#c79aa3',
      primary: '#ff5d73',
      accent: '#ff9a5c',
      onPrimary: '#240408',
      danger: '#ffb347',
    },
  },
  {
    id: 'frost-white',
    name: 'Frost White',
    tokens: {
      bg: '#eef3fb',
      bgDeep: '#e2e9f5',
      panel: 'rgb(255 255 255 / 0.72)',
      panelSolid: '#ffffff',
      line: '#c3d0e6',
      fg: '#121a2e',
      muted: '#51607f',
      primary: '#0b6fd6',
      accent: '#6a45d9',
      onPrimary: '#ffffff',
      success: '#0b7a52',
      warn: '#955a00',
      danger: '#c02043',
      glow: 0.35,
      blur: 14,
      radius: 14,
      scheme: 'light',
    },
  },
  {
    id: 'aurora',
    name: 'Aurora',
    tokens: {
      ...dark,
      bg: '#061014',
      bgDeep: '#03090c',
      panel: 'rgb(14 38 46 / 0.6)',
      panelSolid: '#0e262e',
      line: '#1f4d5a',
      fg: '#e4fbff',
      muted: '#8bb8c2',
      primary: '#5df2d6',
      accent: '#b07cff',
      onPrimary: '#02201b',
    },
  },
  {
    id: 'cyberpunk',
    name: 'Cyberpunk',
    tokens: {
      ...dark,
      bg: '#0c0714',
      bgDeep: '#06030b',
      panel: 'rgb(36 16 56 / 0.6)',
      panelSolid: '#1f0f33',
      line: '#4b2470',
      fg: '#fff4fd',
      muted: '#c39bd0',
      primary: '#ff4fd8',
      accent: '#23e5ff',
      onPrimary: '#26021d',
      warn: '#f6f14a',
      radius: 6,
    },
  },
  {
    id: 'minimal-dark',
    name: 'Minimal Dark',
    tokens: {
      ...dark,
      bg: '#111317',
      bgDeep: '#111317',
      panel: '#1a1d23',
      panelSolid: '#1a1d23',
      line: '#2c313b',
      fg: '#e8eaee',
      muted: '#969dab',
      primary: '#7cb7ff',
      accent: '#a99bff',
      onPrimary: '#06182c',
      glow: 0,
      blur: 0,
      radius: 10,
    },
  },
  {
    id: 'minimal-light',
    name: 'Minimal Light',
    tokens: {
      bg: '#f6f7f9',
      bgDeep: '#f6f7f9',
      panel: '#ffffff',
      panelSolid: '#ffffff',
      line: '#d6dae2',
      fg: '#16191f',
      muted: '#5b6372',
      primary: '#1f5fd0',
      accent: '#6b3fd4',
      onPrimary: '#ffffff',
      success: '#0b7a52',
      warn: '#955a00',
      danger: '#c02043',
      glow: 0,
      blur: 0,
      radius: 10,
      scheme: 'light',
    },
  },
];

export const DEFAULT_THEME_ID = 'system-blue';

export function themeById(id: string): Theme {
  return THEMES.find((theme) => theme.id === id) ?? THEMES[0]!;
}

/** Writes a theme's tokens to the document root. */
export function applyTheme(theme: Theme, root: HTMLElement = document.documentElement): void {
  const { tokens } = theme;
  const vars: Record<string, string> = {
    '--sys-bg': tokens.bg,
    '--sys-bg-deep': tokens.bgDeep,
    '--sys-panel': tokens.panel,
    '--sys-panel-solid': tokens.panelSolid,
    '--sys-line': tokens.line,
    '--sys-fg': tokens.fg,
    '--sys-muted': tokens.muted,
    '--sys-primary': tokens.primary,
    '--sys-accent': tokens.accent,
    '--sys-on-primary': tokens.onPrimary,
    '--sys-success': tokens.success,
    '--sys-warn': tokens.warn,
    '--sys-danger': tokens.danger,
    '--sys-glow': String(tokens.glow),
    '--sys-blur': `${tokens.blur}px`,
    '--sys-radius': `${tokens.radius}px`,
  };
  for (const [name, value] of Object.entries(vars)) root.style.setProperty(name, value);
  root.style.colorScheme = tokens.scheme;
  root.dataset.theme = theme.id;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', tokens.bgDeep);
}
