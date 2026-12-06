// Colour validation and preferences following SlotForge Timing's App Theme.
// Preset colours remain in slotforge-reference.css.

const THEMES: [string, string][] = [
  ['dark', 'Dark'],
  ['light', 'Light'],
  ['midnight', 'Midnight blue'],
  ['forest', 'Forest green'],
  ['sunset', 'Sunset orange'],
  ['violet', 'Violet'],
  ['carbon', 'Carbon and yellow'],
  ['ocean', 'Ocean (light)'],
  ['custom', 'Custom (your own colours)'],
];
/** The custom theme's colours, each a #rrggbb value. */
export type ThemeColors = Record<keyof typeof DEFAULT, string>;
/** The saved theme choice: a preset, or 'custom' with its colours. */
export interface ThemeState {
  theme: string;
  customColors: ThemeColors | null;
}
/** Each custom colour: key, name and what it colours. */
const COLORS: [keyof ThemeColors, string, string][] = [
  ['bg', 'Background', 'The page and drawing canvas'],
  ['panel', 'Panels', 'The header, cards and dialogs'],
  ['ink', 'Text', 'Headings and normal text'],
  ['muted', 'Quiet text', 'Labels, hints and inactive tabs'],
  ['line', 'Lines', 'Borders, dividers and the grid'],
  ['accent', 'Accent', 'Main buttons, selections and active tabs'],
];
const DEFAULT = {
  bg: '#171b21',
  panel: '#222831',
  ink: '#e8e6e1',
  muted: '#98a0ab',
  line: '#343b47',
  accent: '#e5484d',
};
const validTheme = (value: unknown): value is string => THEMES.some(([key]) => key === value);
/** The colour as #rrggbb, or '' when it is not a hex colour. */
function hex(value: unknown): string {
  if (typeof value !== 'string') return '';
  const match = /^#([\da-f]{3}|[\da-f]{6})$/i.exec(value.trim());
  if (!match) return '';
  const digits = match[1].toLowerCase();
  return '#' + (digits.length === 3 ? [...digits].map(c => c + c).join('') : digits);
}
function colors(value: Record<string, unknown> | null | undefined): ThemeColors {
  return Object.fromEntries(COLORS.map(([key]) => [key, hex(value?.[key]) || DEFAULT[key]])) as ThemeColors;
}
/** The saved theme (a preset name, JSON text or an object); anything unreadable is the dark theme. */
// any: the untrusted saved theme (text or parsed JSON), checked here
function read(value: any): ThemeState {
  if (typeof value === 'string') {
    if (validTheme(value)) return { theme: value, customColors: null };
    try {
      value = JSON.parse(value);
    } catch {
      return { theme: 'dark', customColors: null };
    }
  }
  if (!value || typeof value !== 'object' || Array.isArray(value)) return { theme: 'dark', customColors: null };
  return {
    theme: validTheme(value.theme) ? value.theme : 'dark',
    customColors:
      value.customColors && typeof value.customColors === 'object' && !Array.isArray(value.customColors)
        ? colors(value.customColors)
        : null,
  };
}
const luminance = (value: string) => {
  const [r, g, b] = [1, 3, 5]
    .map(i => parseInt(value.slice(i, i + 2), 16) / 255)
    .map(v => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const ratio = (a: string, b: string) => {
  const x = luminance(a),
    y = luminance(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
};
const isLight = (value: unknown): boolean => luminance(hex(value) || DEFAULT.panel) > 0.35;
const onAccent = (value: unknown): string =>
  ratio(hex(value) || DEFAULT.accent, '#ffffff') >= 3.7 ? '#ffffff' : '#000000';
/** Readability warnings for custom colours. */
function problems(value: Record<string, unknown> | null | undefined): string[] {
  const c = colors(value),
    out: string[] = [];
  if (Math.min(ratio(c.ink, c.bg), ratio(c.ink, c.panel)) < 3)
    out.push('Text is too close to the background or panels. Choose more contrasting colours.');
  if (Math.min(ratio(c.muted, c.bg), ratio(c.muted, c.panel)) < 2)
    out.push('Quiet text may be hard to read against the background or panels.');
  if (ratio(c.accent, c.bg) < 2)
    out.push('The accent is close to the background, so selected items may be hard to see.');
  return out;
}
/** The theme passed in the address (sfTheme, sfColors), or null. */
function fromURL(url: URL): { theme: string; customColors?: ThemeColors } | null {
  const theme = url.searchParams.get('sfTheme');
  if (!validTheme(theme)) return null;
  const raw = url.searchParams.get('sfColors');
  if (raw === null) return theme === 'custom' ? null : { theme };
  const parts = raw.split(',');
  if (parts.length !== COLORS.length || parts.some(part => !hex('#' + part)))
    return theme === 'custom' ? null : { theme };
  return {
    theme,
    customColors: Object.fromEntries(COLORS.map(([key], i) => [key, hex('#' + parts[i])])) as ThemeColors,
  };
}
function toURL(url: URL, value: unknown): URL {
  const state = read(value);
  url.searchParams.set('sfTheme', state.theme);
  // Retain custom colours when visiting another file while a preset is active.
  if (state.customColors)
    url.searchParams.set('sfColors', COLORS.map(([key]) => state.customColors![key].slice(1)).join(','));
  else url.searchParams.delete('sfColors');
  return url;
}
export { THEMES, COLORS, DEFAULT, hex, colors, read, validTheme, isLight, onAccent, problems, fromURL, toURL };
