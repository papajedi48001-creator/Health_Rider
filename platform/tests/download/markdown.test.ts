import { expect, test } from 'vitest';
import { headingId, renderMarkdown } from '@/download/markdown';

test('renders the parts the install guide uses', () => {
  const html = renderMarkdown([
    '# คู่มือ', '', '## หลังติดตั้ง (ทั้ง Windows และ Linux)', '',
    'ดู [ข้อ 1](#หลังติดตั้ง-ทั้ง-windows-และ-linux) และ **สำคัญ** `cmd`', '',
    '1. หนึ่ง', '2. สอง', '   - ย่อย', '', '```bash', 'echo "<b>"', '```', '',
    '| ก | ข |', '| --- | --- |', '| `a` | b |',
  ].join('\n'));
  expect(html).toContain('<h3 id="หลังติดตั้ง-ทั้ง-windows-และ-linux">');
  expect(html).toContain('<a href="#หลังติดตั้ง-ทั้ง-windows-และ-linux">ข้อ 1</a>');
  expect(html).toContain('<strong>สำคัญ</strong> <code>cmd</code>');
  expect(html).toMatch(/<ol><li>\s*หนึ่ง\s*<\/li><li>\s*สอง\s*<ul><li>\s*ย่อย/);
  expect(html).toContain('<pre><code>echo &quot;&lt;b&gt;&quot;</code></pre>');
  expect(html).toContain('<th>ก</th><th>ข</th>');
  expect(html).toContain('<td><code>a</code></td>');
});

test('escapes HTML and drops links that are not web, mail or in-page', () => {
  const html = renderMarkdown('<script>alert(1)</script> [x](javascript:alert(1)) [y](https://example.com)');
  expect(html).not.toContain('<script>');
  expect(html).not.toContain('javascript:');
  expect(html).toContain('<a href="https://example.com" target="_blank" rel="noreferrer">y</a>');
  expect(headingId('3. รันตัวติดตั้ง')).toBe('3-รันตัวติดตั้ง');
});
