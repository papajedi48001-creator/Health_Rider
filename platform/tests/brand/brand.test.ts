import { expect, test } from 'vitest';
import { contrast, defaultBrand, normalizeBrand, parseBrandInput, themeCss, themePresets, themeTokens } from '@/brand/brand';

test('the original teal theme keeps its hand-picked shades', () => {
  expect(themeTokens(defaultBrand.theme)).toMatchObject({ primary: '#007f8b', 'primary-bright': '#00a8b4', navy: '#0d2b3e', accent: '#ea580c' });
});

// The original teal keeps its look as shipped; every other preset is held to 4.5:1.
test('every new preset reads: white on the main colours and the menu colour', () => {
  for (const preset of themePresets.slice(1)) {
    const tokens = themeTokens(preset.colors);
    expect(contrast(tokens.primary, '#ffffff')).toBeGreaterThanOrEqual(4.5);
    expect(contrast(tokens.accent, '#ffffff')).toBeGreaterThanOrEqual(4.5);
    expect(contrast(tokens.navy, '#ffffff')).toBeGreaterThanOrEqual(9);
  }
});

test('a colour too light for text is darkened until it reads', () => {
  const tokens = themeTokens({ primary: '#ffd54f', navy: '#90caf9', accent: '#fff59d' });
  expect(contrast(tokens.primary, '#ffffff')).toBeGreaterThanOrEqual(4.5);
  expect(contrast(tokens.accent, '#ffffff')).toBeGreaterThanOrEqual(4.5);
  expect(contrast(tokens.navy, '#ffffff')).toBeGreaterThanOrEqual(9);
});

test('theme CSS sets the colour tokens on :root', () => {
  expect(themeCss(themePresets[1].colors)).toMatch(/^:root\{--primary:#[0-9a-f]{6};.*--navy:#[0-9a-f]{6};/);
});

test('saved settings fill gaps from the defaults and ignore bad colours', () => {
  expect(normalizeBrand({ appName: '  ส่งยาดี ', theme: { primary: 'red', navy: '#112233' }, mascot: { full: 1700000000000, face: 'x' } })).toEqual({
    ...defaultBrand,
    appName: 'ส่งยาดี',
    mascot: { full: 1700000000000, face: null },
    theme: { ...defaultBrand.theme, navy: '#112233' },
  });
  expect(normalizeBrand(null)).toEqual(defaultBrand);
});

test('brand input needs every name and #RRGGBB colours', () => {
  const good = { appName: 'ส่งยาดี', hospitalName: 'โรงพยาบาลตัวอย่าง', hospitalShortName: 'รพ.ตัวอย่าง', mascotName: 'น้องส่งยา', theme: { primary: '#1D4ED8', navy: '#0f1f3d', accent: '#c2410c' } };
  expect(parseBrandInput(good)).toEqual({ input: { ...good, theme: { primary: '#1d4ed8', navy: '#0f1f3d', accent: '#c2410c' } } });
  expect(parseBrandInput({ ...good, appName: '  ' })).toEqual({ error: 'ต้องกรอกชื่อโปรแกรม' });
  expect(parseBrandInput({ ...good, mascotName: 'ก'.repeat(41) })).toEqual({ error: 'ชื่อมาสคอตยาวได้ไม่เกิน 40 ตัวอักษร' });
  expect(parseBrandInput({ ...good, theme: { ...good.theme, navy: 'navy' } })).toEqual({ error: 'สีต้องอยู่ในรูปแบบ #RRGGBB' });
});
