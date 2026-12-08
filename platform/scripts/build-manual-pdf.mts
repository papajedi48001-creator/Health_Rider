// Builds the two manual PDFs in public/manual/ from src/help/manual.ts, so the PDFs and the /help page say the
// same thing: health-rider-user-manual.pdf (everyone) and health-rider-admin-manual.pdf (administrators).
// Run `npm run manual:pdf` after editing the manual or its screenshots in public/manual/img. It works offline:
// the fonts are in scripts/manual-fonts. It needs a Chromium (PLAYWRIGHT_CHROMIUM_PATH, or Playwright's own), and
// records the manual's hash, which a unit test checks.
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { chromium } from '@playwright/test';
import { manualBook, manualUpdated, type ManualBlock, type ManualBook, type ManualSection } from '../src/help/manual.ts';

const root = new URL('..', import.meta.url).pathname;
const out = `${root}public/manual/`;
const release = (JSON.parse(readFileSync(`${root}releases.json`, 'utf8')) as { releases: { version: string }[] }).releases[0].version;

const dataUrl = (file: string, type: string) => `data:${type};base64,${readFileSync(file).toString('base64')}`;
const fonts = readFileSync(`${root}scripts/manual-fonts/fonts.css`, 'utf8')
  .replace(/url\('([^']+)'\)/g, (_, name: string) => `url('${dataUrl(`${root}scripts/manual-fonts/${name}`, 'font/woff2')}')`);
const mascot = dataUrl(`${root}public/brand/mascot.png`, 'image/png');
const shot = (src: string) => dataUrl(`${out}img/${src}.jpg`, 'image/jpeg');

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const rich = (s: string) => esc(s).split('**').map((p, i) => (i % 2 ? `<b class="ui">${p}</b>` : p)).join('');
const roleNames: Record<string, string> = { pharmacy: 'เภสัชกรรม', coordinator: 'ผู้ประสานงาน', rider: 'ไรเดอร์', admin: 'ผู้ดูแลระบบ', auditor: 'ผู้ตรวจสอบ' };

const books: Record<ManualBook, { file: string; title: string; kicker: string; audience: string; footer: string; points: string[] }> = {
  user: {
    file: 'health-rider-user-manual.pdf',
    title: 'คู่มือการใช้งาน',
    kicker: 'ระบบส่งยาถึงบ้าน',
    audience: 'สำหรับเภสัชกรรม ไรเดอร์ ผู้ประสานงาน และผู้ตรวจสอบ',
    footer: 'คู่มือการใช้งาน',
    points: ['ยืนยันรายชื่อจาก HOSxP และพิมพ์ฉลาก QR', 'สแกนรับงานและส่งยาบนมือถือ แม้ไม่มีสัญญาณ', 'ติดตามงาน ตรวจหลักฐาน และออกรายงาน'],
  },
  admin: {
    file: 'health-rider-admin-manual.pdf',
    title: 'คู่มือผู้ดูแลระบบ',
    kicker: 'ระบบส่งยาถึงบ้าน · สำหรับผู้ดูแลระบบ',
    audience: 'เปิดใช้งาน license ตั้งค่าระบบ จัดการผู้ใช้ และดูแลระบบประจำวัน',
    footer: 'คู่มือผู้ดูแลระบบ',
    points: ['เปิดใช้งานและต่ออายุ license', 'ตั้งค่าพื้นฐาน รพ.สต. HOSxP โซน และค่าบริการ', 'บัญชีผู้ใช้ ความคิดเห็น การตรวจสอบ และสำรองข้อมูล'],
  },
};

function render(book: ManualBook): string {
  const info = books[book];
  const sections = manualBook(book);
  let figure = 0;
  const caption = (text: string) => `<figcaption><span>ภาพที่ ${++figure}</span>${esc(text)}</figcaption>`;
  const block = (b: ManualBlock): string => {
    switch (b.kind) {
      case 'p': return `<p>${rich(b.text)}</p>`;
      case 'note': return `<div class="note"><span class="note-tag">ข้อควรรู้</span><p>${rich(b.text)}</p></div>`;
      case 'steps': return `<ol class="steps">${b.items.map((t) => `<li><p>${rich(t)}</p></li>`).join('')}</ol>`;
      case 'list': return `<ul class="bullets">${b.items.map((t) => `<li>${rich(t)}</li>`).join('')}</ul>`;
      case 'table': return `<table><thead><tr>${b.head.map((h) => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${b.rows.map((r) => `<tr>${r.map((c) => `<td>${rich(c)}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
      case 'image': return `<figure class="shot"><div class="frame"><div class="bar"><i></i><i></i><i></i></div><img src="${shot(b.src)}" alt=""></div>${caption(b.caption)}</figure>`;
      case 'phones': return `<div class="phones">${b.items.map((item) => `<figure class="phone"><div class="device"><img src="${shot(item.src)}" alt=""></div>${caption(item.caption)}</figure>`).join('')}</div>`;
    }
  };
  const number = (i: number) => String(i + 1).padStart(2, '0');
  const chapter = (s: ManualSection, i: number) => `
<section class="chapter" id="${s.id}">
  <header class="chapter-head">
    <span class="num">${number(i)}</span>
    <div><h1>${esc(s.title)}</h1>${s.roles && book === 'user' ? `<div class="roles">${s.roles.map((r) => `<span>${roleNames[r]}</span>`).join('')}</div>` : ''}</div>
  </header>
  ${s.blocks.map(block).join('')}
  ${(s.parts ?? []).map((p, j) => `<div class="part"><h2><span>${i + 1}.${j + 1}</span>${esc(p.title)}</h2>${p.blocks.map(block).join('')}</div>`).join('')}
</section>`;
  const toc = sections.map((s, i) => `<li><a href="#${s.id}"><span class="tn">${number(i)}</span><span class="tt">${esc(s.title)}</span></a>${s.parts ? `<div class="tp">${s.parts.map((p) => esc(p.title)).join(' · ')}</div>` : ''}</li>`).join('');

  return `<!doctype html><html lang="th" class="${book}"><head><meta charset="utf-8"><style>
${fonts}
@page { size: A4; margin: 16mm 16mm 18mm; }
@page :first { margin: 0; }
:root { --teal:#007f8b; --teal-dark:#005f68; --navy:#14233f; --soft:#e6f4f5; --line:#d5e0e6; --muted:#5a6782; --amber:#c2610c; --accent:#9fe3e8; }
.admin { --teal:#2f5fb3; --teal-dark:#21468a; --navy:#151b3a; --soft:#e8eefb; --accent:#ffc27a; }
* { box-sizing: border-box; }
body { margin:0; font-family:'Noto Sans Thai', sans-serif; font-size:10.4pt; line-height:1.68; color:#1f2937; -webkit-print-color-adjust:exact; print-color-adjust:exact; }
h1,h2,.cover-title,.num,.tn,.tt,.point b { font-family:'Prompt','Noto Sans Thai',sans-serif; }

.cover { height:297mm; width:210mm; position:relative; overflow:hidden; background:linear-gradient(155deg,var(--navy) 0%,#173b5c 52%,var(--teal) 100%); color:#fff; page-break-after:always; padding:26mm 22mm; }
.admin .cover { background:linear-gradient(155deg,#0d1230 0%,var(--navy) 45%,var(--teal) 100%); }
.cover .ring { position:absolute; border-radius:50%; border:1.5px solid rgba(255,255,255,.12); }
.cover .r1 { width:170mm; height:170mm; right:-60mm; top:-55mm; background:rgba(255,255,255,.05); }
.cover .r2 { width:120mm; height:120mm; left:-45mm; bottom:-40mm; background:rgba(255,255,255,.04); }
.cover .r3 { width:60mm; height:60mm; right:40mm; top:95mm; border-color:rgba(255,255,255,.18); }
.brand { position:relative; display:flex; align-items:center; gap:10px; font-weight:600; letter-spacing:.3px; }
.brand i { width:32px; height:32px; border-radius:9px; background:#fff; display:inline-block; position:relative; }
.brand i::after { content:'+'; position:absolute; inset:0; color:var(--teal); font:700 24px/32px Prompt; text-align:center; font-style:normal; }
.cover-kicker { position:relative; margin-top:30mm; font-size:12.5pt; color:var(--accent); font-weight:600; letter-spacing:.4px; }
.cover-title { position:relative; font-size:40pt; line-height:1.15; font-weight:700; margin:3mm 0 5mm; }
.cover-title small { display:block; font-size:24pt; font-weight:600; opacity:.92; }
.cover-sub { position:relative; font-size:12.5pt; max-width:112mm; opacity:.9; }
.points { position:relative; margin-top:12mm; display:grid; gap:3.5mm; max-width:100mm; }
.point { display:flex; gap:3.5mm; align-items:center; background:rgba(255,255,255,.09); border:1px solid rgba(255,255,255,.14); border-radius:10px; padding:2.6mm 4mm; font-size:10.5pt; }
.point b { flex:none; width:8mm; height:8mm; border-radius:50%; background:var(--accent); color:var(--navy); text-align:center; line-height:8mm; font-size:10pt; }
.cover img { position:absolute; right:10mm; bottom:30mm; width:92mm; z-index:1; filter:drop-shadow(0 10px 20px rgba(0,0,0,.25)); }
.cover-meta { position:absolute; left:22mm; bottom:22mm; font-size:10pt; opacity:.88; z-index:1; }
.cover-meta b { display:block; font-size:12pt; opacity:1; }
.badge { display:inline-block; margin-top:2mm; padding:.6mm 3mm; border-radius:20px; background:rgba(255,255,255,.16); font-size:9pt; }

.toc { page-break-after:always; }
.toc h1 { font-size:22pt; color:var(--navy); margin:0 0 7mm; padding-bottom:3mm; border-bottom:3px solid var(--teal); }
.toc ol { list-style:none; padding:0; margin:0; display:grid; gap:2.6mm; }
.toc li { padding:3mm 4mm; border:1px solid var(--line); border-radius:10px; background:#fbfdfd; break-inside:avoid; }
.toc a { color:inherit; text-decoration:none; display:flex; gap:5mm; align-items:baseline; }
.tn { color:var(--teal); font-weight:700; font-size:15pt; min-width:11mm; }
.tt { font-size:12.5pt; font-weight:600; color:var(--navy); }
.tp { margin:.6mm 0 0 16mm; color:var(--muted); font-size:9.2pt; line-height:1.5; }
.toc-note { margin-top:6mm; color:var(--muted); font-size:9.5pt; }

.chapter { page-break-before:always; }
.chapter-head { display:flex; align-items:center; gap:5mm; background:linear-gradient(120deg,var(--navy),var(--teal)); color:#fff; border-radius:12px; padding:5.5mm 7mm; margin-bottom:6mm; position:relative; overflow:hidden; }
.chapter-head::after { content:''; position:absolute; width:60mm; height:60mm; border-radius:50%; background:rgba(255,255,255,.07); right:-18mm; top:-28mm; }
.chapter-head .num { font-size:30pt; font-weight:700; color:var(--accent); line-height:1; }
.chapter-head h1 { margin:0; font-size:19pt; line-height:1.3; }
.roles { margin-top:1.5mm; display:flex; gap:2mm; flex-wrap:wrap; }
.roles span { background:rgba(255,255,255,.18); border-radius:20px; padding:0 3mm; font-size:8.5pt; }
h2 { font-size:13.5pt; color:var(--navy); margin:7mm 0 3mm; display:flex; gap:3mm; align-items:center; break-after:avoid; }
h2 span { background:var(--soft); color:var(--teal-dark); border-radius:6px; padding:0 2.2mm; font-size:10.5pt; }
p { margin:0 0 3mm; }
b.ui { color:var(--teal-dark); background:var(--soft); border-radius:4px; padding:0 1.2mm; font-weight:600; }
.steps { list-style:none; counter-reset:s; padding:0; margin:0 0 4mm; }
.steps li { counter-increment:s; position:relative; padding:0 0 2.5mm 11mm; break-inside:avoid; }
.steps li::before { content:counter(s); position:absolute; left:0; top:.3mm; width:7mm; height:7mm; border-radius:50%; background:var(--teal); color:#fff; font:600 9.5pt/7mm Prompt; text-align:center; }
.steps li:not(:last-child)::after { content:''; position:absolute; left:3.4mm; top:8mm; bottom:0; border-left:1.5px solid var(--line); }
.steps li p { margin:0; }
.bullets { margin:0 0 4mm; padding-left:6mm; }
.bullets li { margin-bottom:1.5mm; }
.bullets li::marker { color:var(--teal); }
.note { border-left:4px solid var(--amber); background:#fff7ed; border-radius:0 8px 8px 0; padding:2.5mm 4mm; margin:0 0 4mm; break-inside:avoid; }
.note-tag { display:block; font-weight:700; color:var(--amber); font-size:9pt; }
.note p { margin:0; }
table { width:100%; border-collapse:separate; border-spacing:0; margin:2mm 0 5mm; font-size:9.5pt; border:1px solid var(--line); border-radius:8px; overflow:hidden; }
thead { display:table-header-group; }
th { background:var(--navy); color:#fff; text-align:left; padding:2.2mm 3mm; font-weight:600; }
td { padding:2mm 3mm; border-top:1px solid var(--line); vertical-align:top; }
tbody tr:nth-child(even) td { background:#f5f8fa; }
tr { break-inside:avoid; }
td:first-child { font-weight:600; color:var(--navy); }

figure { margin:2mm auto 6mm; break-inside:avoid; }
.shot { width:150mm; }
.frame { border:1px solid #c9d6de; border-radius:10px; overflow:hidden; box-shadow:0 3mm 7mm rgba(20,35,63,.13); background:#fff; }
.bar { height:6mm; background:#eef3f6; border-bottom:1px solid #d9e3e9; display:flex; gap:1.6mm; align-items:center; padding-left:3mm; }
.bar i { width:2.2mm; height:2.2mm; border-radius:50%; background:#c5d1d9; }
.bar i:first-child { background:#f08a7e; } .bar i:nth-child(2) { background:#f4c56a; } .bar i:nth-child(3) { background:#7cc98f; }
.shot img { display:block; width:100%; }
figcaption { margin-top:2.2mm; font-size:9pt; color:var(--muted); text-align:center; }
figcaption span { color:var(--teal-dark); font-weight:600; margin-right:2mm; }
.phones { display:flex; gap:10mm; justify-content:center; align-items:flex-start; margin:2mm 0 6mm; break-inside:avoid; }
.phone { margin:0; width:58mm; }
.device { border:2.6mm solid #1b2232; border-radius:7mm; overflow:hidden; box-shadow:0 3mm 7mm rgba(20,35,63,.2); background:#fff; }
.device img { display:block; width:100%; }
</style></head><body>
<div class="cover">
  <div class="ring r1"></div><div class="ring r2"></div><div class="ring r3"></div>
  <div class="brand"><i></i> ภูไทไรเดอร์ · Health Rider</div>
  <div class="cover-kicker">${esc(info.kicker)}</div>
  <div class="cover-title">${esc(info.title)}<small>ภูไทไรเดอร์</small></div>
  <div class="cover-sub">${esc(info.audience)}</div>
  <div class="points">${info.points.map((p, i) => `<div class="point"><b>${i + 1}</b>${esc(p)}</div>`).join('')}</div>
  <img src="${mascot}" alt="">
  <div class="cover-meta"><b>ฉบับปรับปรุง ${esc(manualUpdated)}</b>ตรงกับเวอร์ชัน ${esc(release)} · เปิดอ่านในโปรแกรมได้ที่เมนู คู่มือการใช้งาน<br><span class="badge">ภาพหน้าจอจากระบบสาธิต ชื่อผู้ป่วยทั้งหมดเป็นข้อมูลสมมติ</span></div>
</div>
<div class="toc"><h1>สารบัญ</h1><ol>${toc}</ol>
<p class="toc-note">${book === 'user' ? 'ผู้ดูแลระบบอ่านการเปิดใช้งาน license และการตั้งค่าระบบได้ใน คู่มือผู้ดูแลระบบ' : 'การใช้งานเมนูของเภสัชกรรม ไรเดอร์ ผู้ประสานงาน และรายงาน อยู่ใน คู่มือการใช้งาน ส่วนการติดตั้งบน Windows และ Linux อยู่ในคู่มือติดตั้งที่หน้าดาวน์โหลด'}</p></div>
${sections.map(chapter).join('')}
</body></html>`;
}

const browser = await chromium.launch(process.env.PLAYWRIGHT_CHROMIUM_PATH ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH } : {});
const page = await browser.newPage();
for (const book of ['user', 'admin'] as const) {
  await page.setContent(render(book), { waitUntil: 'load' });
  await page.evaluate(() => document.fonts.ready);
  await page.pdf({
    path: `${out}${books[book].file}`, format: 'A4', printBackground: true, preferCSSPageSize: true, displayHeaderFooter: true,
    headerTemplate: '<span></span>',
    footerTemplate: `<div style="width:100%;font-size:8px;color:#5a6782;padding:0 16mm;display:flex;justify-content:space-between;font-family:sans-serif"><span>ภูไทไรเดอร์ · ${books[book].footer}</span><span class="pageNumber"></span></div>`,
  });
}
await browser.close();
writeFileSync(`${out}manual-source.sha256`, `${createHash('sha256').update(readFileSync(`${root}src/help/manual.ts`)).digest('hex')}\n`);
