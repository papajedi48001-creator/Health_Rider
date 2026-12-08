// What an installation may rename or recolour: the program, the hospital, the mascot and the colour theme.
// Pure data and colour maths, shared by the server (which reads the saved settings) and the browser.

export type ThemeColors = { primary: string; navy: string; accent: string };

export type BrandSettings = {
  appName: string;
  hospitalName: string;
  // The short form printed on parcel labels, e.g. "รพ.วาริชภูมิ".
  hospitalShortName: string;
  mascotName: string;
  // Versions (upload times in ms) of an uploaded mascot picture; null keeps the original drawing.
  mascot: { full: number | null; face: number | null };
  theme: ThemeColors;
};

export type ThemePreset = { id: string; label: string; colors: ThemeColors };

export const themePresets: ThemePreset[] = [
  { id: 'teal', label: 'น้ำทะเล', colors: { primary: '#007f8b', navy: '#0d2b3e', accent: '#ea580c' } },
  { id: 'blue', label: 'น้ำเงินโรงพยาบาล', colors: { primary: '#1d4ed8', navy: '#0f1f3d', accent: '#c2410c' } },
  { id: 'green', label: 'เขียวสาธารณสุข', colors: { primary: '#15803d', navy: '#0f2e1f', accent: '#ea580c' } },
  { id: 'purple', label: 'ม่วง', colors: { primary: '#6d28d9', navy: '#1e1b4b', accent: '#ea580c' } },
  { id: 'rose', label: 'ชมพูเข้ม', colors: { primary: '#be185d', navy: '#3b0d24', accent: '#0f766e' } },
];

export const defaultBrand: BrandSettings = {
  appName: 'ภูไทไรเดอร์',
  hospitalName: 'โรงพยาบาลวาริชภูมิ',
  hospitalShortName: 'รพ.วาริชภูมิ',
  mascotName: 'น้องภูไทไรเดอร์',
  mascot: { full: null, face: null },
  theme: themePresets[0].colors,
};

const hexPattern = /^#[0-9a-f]{6}$/;

export function isHexColor(value: unknown): value is string {
  return typeof value === 'string' && hexPattern.test(value.toLowerCase());
}

type Rgb = [number, number, number];

function toRgb(hex: string): Rgb {
  const value = Number.parseInt(hex.slice(1), 16);
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}

function toHex([r, g, b]: Rgb): string {
  return `#${[r, g, b].map((part) => Math.round(Math.min(255, Math.max(0, part))).toString(16).padStart(2, '0')).join('')}`;
}

// Moves a colour toward another by `amount` (0 to 1).
export function mix(hex: string, toward: string, amount: number): string {
  const from = toRgb(hex);
  const to = toRgb(toward);
  return toHex([0, 1, 2].map((index) => from[index] + (to[index] - from[index]) * amount) as Rgb);
}

function luminance(hex: string): number {
  const [r, g, b] = toRgb(hex).map((part) => {
    const channel = part / 255;
    return channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

// WCAG contrast ratio, 1 to 21.
export function contrast(a: string, b: string): number {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
}

// White text on buttons and the colour as text on white both need 4.5:1; a colour too light is darkened until it reads.
export function readableOnWhite(hex: string): string {
  let colour = hex.toLowerCase();
  for (let step = 0; step < 20 && contrast(colour, '#ffffff') < 4.5; step += 1) colour = mix(colour, '#000000', 0.08);
  return colour;
}

// A navy for the sidebar and headers must stay dark enough for white text.
function darkEnough(hex: string): string {
  let colour = hex.toLowerCase();
  for (let step = 0; step < 20 && contrast(colour, '#ffffff') < 9; step += 1) colour = mix(colour, '#000000', 0.12);
  return colour;
}

export type ThemeTokens = Record<
  'primary' | 'primary-bright' | 'primary-dark' | 'primary-soft' | 'primary-tint' | 'navy' | 'navy-soft' | 'accent' | 'accent-bright' | 'ink',
  string
>;

// The original teal theme keeps its hand-picked shades, so installs that never change the theme look exactly as before.
const tealTokens: ThemeTokens = {
  primary: '#007f8b', 'primary-bright': '#00a8b4', 'primary-dark': '#006771', 'primary-soft': '#e3f4f5', 'primary-tint': '#d8f0f1',
  navy: '#0d2b3e', 'navy-soft': '#173c52', accent: '#ea580c', 'accent-bright': '#f97316', ink: '#13283a',
};

export function themeTokens(colors: ThemeColors): ThemeTokens {
  const teal = themePresets[0].colors;
  if (colors.primary === teal.primary && colors.navy === teal.navy && colors.accent === teal.accent) return tealTokens;
  const primary = readableOnWhite(colors.primary);
  const navy = darkEnough(colors.navy);
  const accent = readableOnWhite(colors.accent);
  return {
    primary,
    'primary-bright': mix(primary, '#ffffff', 0.25),
    'primary-dark': mix(primary, '#000000', 0.2),
    'primary-soft': mix(primary, '#ffffff', 0.89),
    'primary-tint': mix(primary, '#ffffff', 0.82),
    navy,
    'navy-soft': mix(navy, '#ffffff', 0.08),
    accent,
    'accent-bright': mix(accent, '#ffffff', 0.15),
    ink: mix(navy, '#000000', 0.1),
  };
}

export function themeCss(colors: ThemeColors): string {
  const tokens = themeTokens(colors);
  return `:root{${Object.entries(tokens).map(([name, value]) => `--${name}:${value};`).join('')}}`;
}

function text(value: unknown, fallback: string, max = 80): string {
  return typeof value === 'string' && value.trim() ? value.trim().slice(0, max) : fallback;
}

// Fills anything missing or malformed in saved settings from the defaults.
export function normalizeBrand(value: unknown, fallback: BrandSettings = defaultBrand): BrandSettings {
  const saved = (value && typeof value === 'object' ? value : {}) as Record<string, unknown>;
  const theme = (saved.theme && typeof saved.theme === 'object' ? saved.theme : {}) as Record<string, unknown>;
  const mascot = (saved.mascot && typeof saved.mascot === 'object' ? saved.mascot : {}) as Record<string, unknown>;
  const version = (value: unknown) => (typeof value === 'number' && Number.isSafeInteger(value) && value > 0 ? value : null);
  return {
    appName: text(saved.appName, fallback.appName, 40),
    hospitalName: text(saved.hospitalName, fallback.hospitalName),
    hospitalShortName: text(saved.hospitalShortName, fallback.hospitalShortName, 40),
    mascotName: text(saved.mascotName, fallback.mascotName, 40),
    mascot: { full: version(mascot.full), face: version(mascot.face) },
    theme: {
      primary: isHexColor(theme.primary) ? theme.primary.toLowerCase() : fallback.theme.primary,
      navy: isHexColor(theme.navy) ? theme.navy.toLowerCase() : fallback.theme.navy,
      accent: isHexColor(theme.accent) ? theme.accent.toLowerCase() : fallback.theme.accent,
    },
  };
}

export type BrandInput = Pick<BrandSettings, 'appName' | 'hospitalName' | 'hospitalShortName' | 'mascotName' | 'theme'>;

const nameLimits: Record<Exclude<keyof BrandInput, 'theme'>, { label: string; max: number }> = {
  appName: { label: 'ชื่อโปรแกรม', max: 40 },
  hospitalName: { label: 'ชื่อหน่วยงาน', max: 80 },
  hospitalShortName: { label: 'ชื่อย่อหน่วยงาน', max: 40 },
  mascotName: { label: 'ชื่อมาสคอต', max: 40 },
};

// Checks what an admin typed; returns the Thai message for the first problem, or the clean input.
export function parseBrandInput(body: unknown): { input: BrandInput } | { error: string } {
  const value = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>;
  const names = {} as Record<keyof typeof nameLimits, string>;
  for (const [key, { label, max }] of Object.entries(nameLimits) as [keyof typeof nameLimits, { label: string; max: number }][]) {
    const raw = typeof value[key] === 'string' ? (value[key] as string).replace(/\s+/g, ' ').trim() : '';
    if (!raw) return { error: `ต้องกรอก${label}` };
    if ([...raw].length > max) return { error: `${label}ยาวได้ไม่เกิน ${max} ตัวอักษร` };
    names[key] = raw;
  }
  const theme = (value.theme && typeof value.theme === 'object' ? value.theme : {}) as Record<string, unknown>;
  for (const key of ['primary', 'navy', 'accent'] as const) {
    if (!isHexColor(theme[key])) return { error: 'สีต้องอยู่ในรูปแบบ #RRGGBB' };
  }
  return {
    input: {
      ...names,
      theme: { primary: (theme.primary as string).toLowerCase(), navy: (theme.navy as string).toLowerCase(), accent: (theme.accent as string).toLowerCase() },
    },
  };
}
