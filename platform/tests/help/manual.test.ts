import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { manual, manualBook, manualFor } from '@/help/manual';

describe('user manual', () => {
  it('puts the sections written for a role right after the overview', () => {
    expect(manualFor('rider').map((section) => section.id)).toEqual(['overview', 'login', 'rider', 'pharmacy', 'coordinator', 'reports', 'faq']);
    expect(manualFor('pharmacy').map((section) => section.id).slice(2, 5)).toEqual(['pharmacy', 'coordinator', 'reports']);
  });

  it('gives administrators both books and everyone else the user manual', () => {
    expect(manualFor('admin')).toHaveLength(manual.length);
    for (const role of ['pharmacy', 'coordinator', 'rider', 'auditor'] as const) expect(manualFor(role)).toEqual(expect.arrayContaining(manualBook('user')));
    expect(manualFor('auditor')).toHaveLength(manualBook('user').length);
    expect(manualBook('admin').map((section) => section.id)).toEqual(['admin-start', 'license', 'admin', 'settings', 'maintenance', 'admin-faq']);
  });

  it('has a screenshot file for every picture', () => {
    const pictures = manual.flatMap((section) => [...section.blocks, ...(section.parts ?? []).flatMap((part) => part.blocks)])
      .flatMap((block) => (block.kind === 'image' ? [block.src] : block.kind === 'phones' ? block.items.map((item) => item.src) : []));
    expect(pictures.length).toBeGreaterThan(30);
    for (const src of pictures) expect(existsSync(`public/manual/img/${src}.jpg`), src).toBe(true);
  });

  it('keeps every screenshot at the size the /help page reserves for it', () => {
    for (const section of manual) {
      for (const block of [...section.blocks, ...(section.parts ?? []).flatMap((part) => part.blocks)]) {
        const shots = block.kind === 'image' ? [{ src: block.src, phone: false }] : block.kind === 'phones' ? block.items.map((item) => ({ src: item.src, phone: true })) : [];
        for (const { src, phone } of shots) expect(jpegSize(`public/manual/img/${src}.jpg`), src).toEqual(phone ? [640, 1313] : [1600, 1000]);
      }
    }
  });

  it('closes every bold marker', () => {
    const texts = manual.flatMap((section) => [...section.blocks, ...(section.parts ?? []).flatMap((part) => part.blocks)])
      .flatMap((block) => (block.kind === 'image' || block.kind === 'phones' ? [] : 'text' in block ? [block.text] : 'items' in block ? block.items : block.rows.flat()));
    for (const text of texts) expect(text.split('**').length % 2, text).toBe(1);
  });
});

describe('manual PDF', () => {
  it('was rebuilt after the last change to the manual (run npm run manual:pdf)', () => {
    const source = createHash('sha256').update(readFileSync('src/help/manual.ts')).digest('hex');
    expect(readFileSync('public/manual/manual-source.sha256', 'utf8').trim()).toBe(source);
    expect(existsSync('public/manual/health-rider-user-manual.pdf')).toBe(true);
    expect(existsSync('public/manual/health-rider-admin-manual.pdf')).toBe(true);
  });
});

// Width and height from a JPEG's start-of-frame marker.
function jpegSize(file: string): [number, number] {
  const data = readFileSync(file);
  let at = 2;
  while (at < data.length) {
    const marker = data[at + 1];
    const length = data.readUInt16BE(at + 2);
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) return [data.readUInt16BE(at + 7), data.readUInt16BE(at + 5)];
    at += 2 + length;
  }
  throw new Error(`no size in ${file}`);
}
