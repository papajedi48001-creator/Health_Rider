#!/usr/bin/env node
// Vendor back office for Health Rider token keys: makes the signing key, issues, renews and revokes keys, and
// lists customers by expiry with their contact details, exports CSV and backs the key folder up, from the command line or a page on this computer (`serve`). Plain Node 22, no
// packages. The private key and the ledger live in the key folder (default ~/.health-rider-license), never in
// the repo.
import { createPrivateKey, createPublicKey, generateKeyPairSync, randomBytes, sign, verify } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { homedir } from 'node:os';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { pathToFileURL } from 'node:url';

// Must match canonicalJson in platform/src/license/license.ts byte for byte.
export function canonicalJson(value) {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  if (value && typeof value === 'object') {
    const entries = Object.entries(value).filter(([, item]) => item !== undefined).sort(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0));
    return `{${entries.map(([key, item]) => `${JSON.stringify(key)}:${canonicalJson(item)}`).join(',')}}`;
  }
  return JSON.stringify(value);
}

const plans = { monthly: 'รายเดือน', yearly: 'รายปี', lifetime: 'ตลอดชีพ' };
const installationPattern = /^HR-[0-9A-HJKMNP-TV-Z]{4}-[0-9A-HJKMNP-TV-Z]{4}-[0-9A-HJKMNP-TV-Z]{4}$/;

const bangkokToday = () => new Date(Date.now() + 7 * 3_600_000).toISOString().slice(0, 10);
const addDays = (date, days) => new Date(Date.parse(`${date}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
function addMonths(date, months) {
  const value = new Date(`${date}T00:00:00Z`);
  const day = value.getUTCDate();
  value.setUTCDate(1);
  value.setUTCMonth(value.getUTCMonth() + months);
  // 31 Jan plus a month is the last day of February, not 3 March.
  const last = new Date(Date.UTC(value.getUTCFullYear(), value.getUTCMonth() + 1, 0)).getUTCDate();
  value.setUTCDate(Math.min(day, last));
  return value.toISOString().slice(0, 10);
}
const daysUntil = (date) => Math.round((Date.parse(`${date}T00:00:00Z`) - Date.parse(`${bangkokToday()}T00:00:00Z`)) / 86_400_000);

class ToolError extends Error {}
const fail = (message) => { throw new ToolError(message); };

function paths(dir) {
  const root = path.resolve(dir ?? process.env.HR_LICENSE_DIR ?? path.join(homedir(), '.health-rider-license'));
  return {
    root, privateKey: path.join(root, 'private-key.pem'), publicKey: path.join(root, 'public-key.txt'), ledger: path.join(root, 'ledger.json'),
    // Contact details by installation ID, and when the folder was last backed up. Kept apart from ledger.json so
    // the ledger keeps the shape older copies of this tool wrote.
    contacts: path.join(root, 'customers.json'), meta: path.join(root, 'meta.json'),
  };
}

const readJson = (file, fallback) => (existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : fallback);
const writeJson = (file, value) => writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`, { mode: 0o600 });
const contactFields = ['facilityCode', 'contact', 'phone', 'email', 'note'];

function cleanContact(fields = {}) {
  const contact = {};
  for (const field of contactFields) {
    const value = fields[field];
    if (value === undefined || value === null) continue;
    const text = String(value).trim();
    if (text.length > 500) fail('ข้อมูลติดต่อยาวเกินไป');
    contact[field] = text;
  }
  if (contact.email && !/^[^\s@]+@[^\s@]+$/.test(contact.email)) fail('อีเมลไม่ถูกต้อง');
  if (contact.facilityCode) contact.facilityCode = contact.facilityCode.toUpperCase();
  if (contact.facilityCode && !/^[0-9A-Z-]{1,20}$/.test(contact.facilityCode)) fail('รหัสสถานบริการใช้ได้เฉพาะตัวอักษรอังกฤษ ตัวเลข และ -');
  return contact;
}

// Saves only the fields given, so `customer HR-... --phone ...` leaves the rest as they were.
export function setCustomer(files, installationId, fields) {
  const id = String(installationId ?? '').trim().toUpperCase();
  if (!readLedger(files).some((entry) => entry.installationId === id)) fail(`ไม่พบเครื่อง ${id} ในสมุดรายชื่อ`);
  const contacts = readJson(files.contacts, {});
  contacts[id] = { ...contacts[id], ...cleanContact(fields) };
  writeJson(files.contacts, contacts);
  return { installationId: id, ...contacts[id] };
}

function readLedger(files) {
  return existsSync(files.ledger) ? JSON.parse(readFileSync(files.ledger, 'utf8')) : [];
}

function writeLedger(files, ledger) {
  writeFileSync(files.ledger, `${JSON.stringify(ledger, null, 2)}\n`, { mode: 0o600 });
}

function keygen(files) {
  if (existsSync(files.privateKey)) fail(`มี private key อยู่แล้วที่ ${files.privateKey} ห้ามสร้างทับ เพราะ key ที่ออกไปแล้วจะใช้ไม่ได้`);
  mkdirSync(files.root, { recursive: true, mode: 0o700 });
  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  const publicBase64 = publicKey.export({ type: 'spki', format: 'der' }).toString('base64');
  writeFileSync(files.privateKey, privateKey.export({ type: 'pkcs8', format: 'pem' }), { mode: 0o600 });
  writeFileSync(files.publicKey, `${publicBase64}\n`);
  writeLedger(files, []);
  return { root: files.root, publicKey: publicBase64 };
}

function tokenFor(files, body) {
  if (!existsSync(files.privateKey)) fail(`ไม่พบ private key ที่ ${files.privateKey} รัน keygen ก่อน`);
  const payload = Buffer.from(canonicalJson(body));
  const signature = sign(null, payload, createPrivateKey(readFileSync(files.privateKey)));
  return `HR1.${payload.toString('base64url')}.${signature.toString('base64url')}`;
}

function endFor(plan, start) {
  if (plan === 'monthly') return addDays(addMonths(start, 1), -1);
  if (plan === 'yearly') return addDays(addMonths(start, 12), -1);
  return null;
}

function parseLimit(value, label) {
  if (value === undefined || value === null || value === '' || value === 'unlimited') return null;
  const limit = Number(value);
  if (!Number.isInteger(limit) || limit < 1) fail(`${label} ต้องเป็นจำนวนเต็มบวก หรือเว้นว่างถ้าไม่จำกัด`);
  return limit;
}

function record(files, ledger, body) {
  const token = tokenFor(files, body);
  const { v: _v, product: _product, ...entry } = body;
  ledger.push({ ...entry, token, revoked: false });
  writeLedger(files, ledger);
  return { ...entry, token };
}

function nextKeyId(ledger) {
  const year = Number(bangkokToday().slice(0, 4)) + 543;
  const count = ledger.filter((entry) => entry.keyId.startsWith(`HRL-${year}-`)).length + 1;
  return `HRL-${year}-${String(count).padStart(4, '0')}`;
}

export function issue(files, { name, installationId, plan, start, maxRiders, maxDeliveries, ...contact }) {
  if (!plans[plan]) fail('ประเภทต้องเป็น monthly, yearly หรือ lifetime');
  if (!name?.trim()) fail('ต้องระบุชื่อหน่วยงาน');
  const id = String(installationId ?? '').trim().toUpperCase();
  if (!installationPattern.test(id)) fail('รหัสเครื่องต้องเป็นรูปแบบ HR-XXXX-XXXX-XXXX ตามที่หน้าจอล็อกแสดง');
  const details = cleanContact(contact);
  const ledger = readLedger(files);
  const from = start || bangkokToday();
  // The facility code goes into the key too, so releases can be aimed at this hospital (releases.json audience).
  const licensee = details.facilityCode ? { name: name.trim(), code: details.facilityCode } : { name: name.trim() };
  const entry = record(files, ledger, {
    v: 1, product: 'health-rider', keyId: nextKeyId(ledger), licensee, installationId: id, plan,
    issuedAt: bangkokToday(), startsAt: from, expiresAt: endFor(plan, from),
    maxRiders: parseLimit(maxRiders, 'จำนวนไรเดอร์'), maxDeliveriesPerMonth: parseLimit(maxDeliveries, 'งานส่งต่อเดือน'),
  });
  if (Object.values(details).some(Boolean)) setCustomer(files, id, details);
  return entry;
}

// A renewal runs on from the day after the current key ends, so renewing early never loses days.
export function renew(files, installationId, { plan, maxRiders, maxDeliveries } = {}) {
  const ledger = readLedger(files);
  const last = ledger.filter((entry) => entry.installationId === String(installationId).trim().toUpperCase() && !entry.revoked).at(-1);
  if (!last) fail(`ไม่พบ key ที่ใช้งานอยู่ของเครื่อง ${installationId}`);
  const nextPlan = plan || last.plan;
  if (!plans[nextPlan]) fail('ประเภทต้องเป็น monthly, yearly หรือ lifetime');
  const start = !last.expiresAt || last.expiresAt < bangkokToday() ? bangkokToday() : addDays(last.expiresAt, 1);
  // A facility code saved since the last key (customer --facility-code) is carried into the new one.
  const code = readJson(files.contacts, {})[last.installationId]?.facilityCode;
  const licensee = code ? { name: last.licensee.name, code } : { name: last.licensee.name };
  return record(files, ledger, {
    v: 1, product: 'health-rider', keyId: nextKeyId(ledger), licensee, installationId: last.installationId, plan: nextPlan,
    issuedAt: bangkokToday(), startsAt: start, expiresAt: endFor(nextPlan, start),
    maxRiders: maxRiders === undefined ? last.maxRiders : parseLimit(maxRiders, 'จำนวนไรเดอร์'),
    maxDeliveriesPerMonth: maxDeliveries === undefined ? last.maxDeliveriesPerMonth : parseLimit(maxDeliveries, 'งานส่งต่อเดือน'),
  });
}

// The first day a key counts from. Keys issued before startsAt was recorded are worked back from their end.
export function startOf(entry) {
  if (entry.startsAt) return entry.startsAt;
  if (!entry.expiresAt) return entry.issuedAt;
  return addMonths(addDays(entry.expiresAt, 1), entry.plan === 'monthly' ? -1 : -12);
}

// Fixes a key issued with the wrong plan, limits, name or start: the key and every key issued for the machine
// after it (renewals run on from its end, so they are wrong too) are replaced by one new key. The replaced keys
// are marked revoked; if any of them already reached the hospital, add the printed line to revoked.ts.
export function correct(files, keyId, { name, plan, start, maxRiders, maxDeliveries } = {}) {
  const ledger = readLedger(files);
  const target = ledger.find((entry) => entry.keyId === keyId);
  if (!target) fail(`ไม่พบ key ${keyId}`);
  if (target.revoked) fail(`key ${keyId} ถูกยกเลิกแล้ว แก้ไขได้เฉพาะ key ที่ใช้งานอยู่`);
  const nextPlan = plan || target.plan;
  if (!plans[nextPlan]) fail('ประเภทต้องเป็น monthly, yearly หรือ lifetime');
  const from = start || startOf(target);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(from)) fail('วันเริ่มต้องเป็นรูปแบบ YYYY-MM-DD');
  const position = ledger.indexOf(target);
  const replaced = ledger.filter((entry, index) => index >= position && entry.installationId === target.installationId && !entry.revoked);
  const code = readJson(files.contacts, {})[target.installationId]?.facilityCode;
  const licenseeName = name?.trim() || target.licensee.name;
  const licensee = code ? { name: licenseeName, code } : { name: licenseeName };
  const keepOr = (value, fallback, label) => (value === undefined ? fallback : parseLimit(value, label));
  const body = {
    v: 1, product: 'health-rider', keyId: nextKeyId(ledger), licensee, installationId: target.installationId, plan: nextPlan,
    issuedAt: bangkokToday(), startsAt: from, expiresAt: endFor(nextPlan, from),
    maxRiders: keepOr(maxRiders, target.maxRiders, 'จำนวนไรเดอร์'),
    maxDeliveriesPerMonth: keepOr(maxDeliveries, target.maxDeliveriesPerMonth, 'งานส่งต่อเดือน'),
  };
  for (const entry of replaced) {
    entry.revoked = true;
    entry.replacedBy = body.keyId;
  }
  const entry = record(files, ledger, body);
  const revoked = ledger.filter((item) => item.revoked).map((item) => item.keyId);
  return {
    ...entry,
    replaced: replaced.map((item) => item.keyId),
    line: `export const revokedKeyIds: readonly string[] = ${JSON.stringify(revoked).replaceAll('"', "'").replaceAll(',', ', ')};`,
  };
}

export function revoke(files, keyId) {
  const ledger = readLedger(files);
  const entry = ledger.find((item) => item.keyId === keyId);
  if (!entry) fail(`ไม่พบ key ${keyId}`);
  entry.revoked = true;
  writeLedger(files, ledger);
  const revoked = ledger.filter((item) => item.revoked).map((item) => item.keyId);
  return { keyId, line: `export const revokedKeyIds: readonly string[] = ${JSON.stringify(revoked).replaceAll('"', "'").replaceAll(',', ', ')};` };
}

// One row per installation, its latest key and contact details, sorted so the first to run out comes first.
export function customers(files) {
  const latest = new Map();
  for (const entry of readLedger(files)) if (!entry.revoked) latest.set(entry.installationId, entry);
  const contacts = readJson(files.contacts, {});
  return [...latest.values()]
    .map((entry) => ({ ...entry, ...contacts[entry.installationId], startsAt: startOf(entry), daysLeft: entry.expiresAt ? daysUntil(entry.expiresAt) : null }))
    .sort((left, right) => (left.daysLeft ?? Infinity) - (right.daysLeft ?? Infinity));
}

// Every key a machine was given, revoked ones included, newest first.
export function history(files, installationId) {
  const id = String(installationId ?? '').trim().toUpperCase();
  const rows = readLedger(files).filter((entry) => entry.installationId === id).map((entry) => ({ ...entry, startsAt: startOf(entry) })).reverse();
  if (rows.length === 0) fail(`ไม่พบเครื่อง ${id} ในสมุดรายชื่อ`);
  return rows;
}

const csvCell = (value) => {
  const text = value === null || value === undefined ? '' : String(value);
  // A leading = + - @ would run as a formula when the file is opened in Excel.
  const safe = /^[=+\-@]/.test(text) ? `'${text}` : text;
  return /[",\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
};

// All keys ever issued with each customer's contact details. The BOM makes Excel read the Thai correctly.
export function exportCsv(files) {
  const contacts = readJson(files.contacts, {});
  const header = ['เลขที่ key', 'หน่วยงาน', 'รหัสสถานบริการ', 'รหัสเครื่อง', 'ประเภท', 'ออกเมื่อ', 'ใช้ได้ถึง', 'ไรเดอร์สูงสุด', 'งานส่งต่อเดือน', 'สถานะ', 'ผู้ติดต่อ', 'โทร', 'อีเมล', 'หมายเหตุ'];
  const rows = readLedger(files).map((entry) => {
    const contact = contacts[entry.installationId] ?? {};
    return [entry.keyId, entry.licensee?.name, contact.facilityCode, entry.installationId, plans[entry.plan] ?? entry.plan, entry.issuedAt, entry.expiresAt ?? 'ตลอดชีพ',
      entry.maxRiders ?? 'ไม่จำกัด', entry.maxDeliveriesPerMonth ?? 'ไม่จำกัด', entry.revoked ? 'ยกเลิกแล้ว' : 'ใช้งาน',
      contact.contact, contact.phone, contact.email, contact.note];
  });
  return `\uFEFF${[header, ...rows].map((row) => row.map(csvCell).join(',')).join('\r\n')}\r\n`;
}

const backupFiles = ['private-key.pem', 'public-key.txt', 'ledger.json', 'customers.json'];
const backupDueDays = 30;

// Copies the key folder into a new dated folder under `to` (a USB drive or a synced folder), then notes the time.
export function backup(files, to) {
  if (!to?.trim()) fail('ระบุโฟลเดอร์ที่จะสำรองไป เช่น ไดรฟ์ USB');
  if (!existsSync(files.privateKey)) fail(`ไม่พบ private key ที่ ${files.privateKey}`);
  const target = path.resolve(to.trim());
  if (!existsSync(target)) fail(`ไม่พบโฟลเดอร์ ${target}`);
  if (target === files.root || target.startsWith(`${files.root}${path.sep}`)) fail('สำรองไว้ในโฟลเดอร์กุญแจเองไม่ได้ เลือกไดรฟ์หรือโฟลเดอร์อื่น');
  const stamp = new Date(Date.now() + 7 * 3_600_000).toISOString().slice(0, 16).replace('T', '-').replace(':', '');
  const folder = path.join(target, `health-rider-license-backup-${stamp}`);
  mkdirSync(folder, { recursive: true, mode: 0o700 });
  const copied = backupFiles.filter((name) => existsSync(path.join(files.root, name)));
  for (const name of copied) copyFileSync(path.join(files.root, name), path.join(folder, name));
  writeJson(files.meta, { ...readJson(files.meta, {}), lastBackupAt: new Date().toISOString(), lastBackupTo: folder });
  return { folder, files: copied };
}

// When the folder was last backed up and whether that is too long ago (or never), for the page and `list`.
export function backupStatus(files) {
  const { lastBackupAt = null, lastBackupTo = null } = readJson(files.meta, {});
  const days = lastBackupAt ? Math.floor((Date.now() - Date.parse(lastBackupAt)) / 86_400_000) : null;
  return { lastBackupAt, lastBackupTo, days, due: days === null || days >= backupDueDays };
}

function check(files, token) {
  const [prefix, payload, signature] = token.trim().split('.');
  const publicKey = createPublicKey({ key: Buffer.from(readFileSync(files.publicKey, 'utf8').trim(), 'base64'), format: 'der', type: 'spki' });
  const ok = prefix === 'HR1' && !!payload && !!signature && verify(null, Buffer.from(payload, 'base64url'), publicKey, Buffer.from(signature, 'base64url'));
  if (!ok) fail('ไม่ถูกต้อง: ลายเซ็นไม่ตรงกับกุญแจนี้ หรือ key ถูกแก้ไข');
  return JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
}

function printKey(entry) {
  console.log(`ออก key ${entry.keyId} ให้ ${entry.licensee.name}`);
  console.log(`  เครื่อง: ${entry.installationId} · ประเภท: ${plans[entry.plan]} · ใช้ได้ถึง: ${entry.expiresAt ?? 'ตลอดชีพ'}`);
  console.log(`  ไรเดอร์: ${entry.maxRiders ?? 'ไม่จำกัด'} · งานส่งต่อเดือน: ${entry.maxDeliveriesPerMonth ?? 'ไม่จำกัด'}`);
  console.log('\nส่ง token key นี้ให้หน่วยงาน (ทั้งบรรทัด):');
  console.log(entry.token);
}

function page(csrf) {
  return `<!doctype html><html lang="th"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>จัดการ token key</title>
<style>body{font-family:Tahoma,'Noto Sans Thai',sans-serif;margin:0;background:#eef3f7;color:#13283a}main{max-width:1200px;margin:0 auto;padding:24px 16px}
section{background:#fff;border-radius:12px;padding:16px 20px;margin:0 0 16px;box-shadow:0 1px 4px rgba(0,0,0,.06)}h1{margin:0 0 16px}h2{margin:0 0 12px;font-size:1.1rem}
form{display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:10px;align-items:end}label{display:grid;gap:4px;font-size:.9rem}
input,select,textarea{font:inherit;width:100%;box-sizing:border-box;padding:8px;border:1px solid #cfd8e0;border-radius:8px}button{font:inherit;padding:9px 14px;border:0;border-radius:8px;background:#007f8b;color:#fff;cursor:pointer}
button.secondary{background:#e3f4f5;color:#006771}button.danger{background:#fde8e6;color:#b42318}table{width:100%;border-collapse:collapse;font-size:.9rem}th,td{text-align:left;padding:8px;border-bottom:1px solid #e5ebf0;vertical-align:top}
code{font-family:ui-monospace,monospace}.soon{color:#b45309;font-weight:700}.over{color:#b42318;font-weight:700}#result{white-space:pre-wrap;word-break:break-all}.actions{display:flex;gap:6px;flex-wrap:wrap}
.muted{color:#5b6b7a;font-size:.85rem}.warn{background:#fff7e6;border:1px solid #f5c26b;padding:10px 14px;border-radius:10px;margin:0 0 12px}.ok{color:#047857}
.toolbar{display:flex;gap:10px;flex-wrap:wrap;align-items:center;margin:0 0 12px}.toolbar input{flex:1;min-width:220px}tr.revoked td{color:#8a97a3;text-decoration:line-through}
dialog{border:0;border-radius:14px;padding:20px;max-width:760px;width:calc(100% - 32px);box-shadow:0 10px 40px rgba(0,0,0,.25)}dialog form{margin-top:8px}.full{grid-column:1/-1}</style></head>
<body><main><h1>จัดการ token key ภูไทไรเดอร์</h1>
<section><h2>สำรองโฟลเดอร์กุญแจ</h2><div id="backupState"></div><form id="backup"><label class="full">โฟลเดอร์ปลายทาง (เช่น ไดรฟ์ USB E:\\ หรือโฟลเดอร์ที่ซิงก์ขึ้นคลาวด์)<input name="to" required></label><button>สำรองตอนนี้</button></form>
<p class="muted">ไฟล์สำรองมี private key ด้วย เก็บไว้ในที่ที่คนอื่นเข้าไม่ถึง ห้ามส่งให้ใคร</p></section>
<section><h2>ออก key ใหม่</h2><form id="issue">
<label>ชื่อหน่วยงาน<input name="name" required></label><label>รหัสสถานบริการ<input name="facilityCode" placeholder="เช่น EA1109300"></label><label>รหัสเครื่อง<input name="installationId" placeholder="HR-XXXX-XXXX-XXXX" required></label>
<label>ประเภท<select name="plan"><option value="monthly">รายเดือน</option><option value="yearly" selected>รายปี</option><option value="lifetime">ตลอดชีพ</option></select></label>
<label>เริ่มวันที่<input name="start" type="date"></label><label>ไรเดอร์สูงสุด (ว่าง = ไม่จำกัด)<input name="maxRiders" type="number" min="1"></label>
<label>งานส่งต่อเดือน (ว่าง = ไม่จำกัด)<input name="maxDeliveries" type="number" min="1"></label>
<label>ผู้ติดต่อ<input name="contact"></label><label>โทร<input name="phone"></label><label>อีเมล<input name="email" type="email"></label>
<label class="full">หมายเหตุ (เช่น เลขที่ใบเสร็จ เงื่อนไขพิเศษ)<input name="note"></label><button>ออก key</button></form></section>
<section><h2>Token key ล่าสุด</h2><p id="result">ยังไม่ได้ออก key ในรอบนี้</p><button class="secondary" id="copy" hidden>คัดลอก key</button></section>
<section><h2>ลูกค้า</h2><div class="toolbar"><input id="search" placeholder="ค้นหาชื่อหน่วยงาน รหัสสถานบริการ รหัสเครื่อง เลขที่ key หรือผู้ติดต่อ"><button class="secondary" id="csv">ดาวน์โหลด CSV</button></div>
<table><thead><tr><th>หน่วยงาน</th><th>ผู้ติดต่อ</th><th>รหัสเครื่อง</th><th>เลขที่ key</th><th>ประเภท</th><th>ใช้ได้ถึง</th><th>เหลือ</th><th>ไรเดอร์</th><th></th></tr></thead><tbody id="rows"></tbody></table></section>
</main>
<dialog id="detail"><h2 id="detailTitle"></h2><form id="contactForm"><input type="hidden" name="installationId">
<label>รหัสสถานบริการ<input name="facilityCode"></label><label>ผู้ติดต่อ<input name="contact"></label><label>โทร<input name="phone"></label><label>อีเมล<input name="email" type="email"></label>
<label class="full">หมายเหตุ<textarea name="note" rows="2"></textarea></label><button>บันทึกข้อมูลติดต่อ</button></form>
<h2 style="margin-top:18px">ประวัติ key ของเครื่องนี้</h2><table><thead><tr><th>เลขที่ key</th><th>ประเภท</th><th>ออกเมื่อ</th><th>ใช้ได้ถึง</th><th>ไรเดอร์</th><th>สถานะ</th><th></th></tr></thead><tbody id="historyRows"></tbody></table>
<p style="text-align:right;margin:14px 0 0"><button class="secondary" id="closeDetail">ปิด</button></p></dialog>
<dialog id="fix"><h2 id="fixTitle">แก้ไข key</h2><p class="muted" id="fixNote"></p><form id="fixForm"><input type="hidden" name="keyId">
<label>ชื่อหน่วยงาน<input name="name" required></label><label>ประเภท<select name="plan"><option value="monthly">รายเดือน</option><option value="yearly">รายปี</option><option value="lifetime">ตลอดชีพ</option></select></label>
<label>เริ่มวันที่<input name="start" type="date" required></label><label>ไรเดอร์สูงสุด (ว่าง = ไม่จำกัด)<input name="maxRiders" type="number" min="1"></label>
<label>งานส่งต่อเดือน (ว่าง = ไม่จำกัด)<input name="maxDeliveries" type="number" min="1"></label>
<p class="full" id="fixEnd"></p><button>ออก key ใหม่แทน</button><button type="button" class="secondary" id="closeFix">ยกเลิก</button></form></dialog>
<script>
const csrf=${JSON.stringify(csrf)};const plans=${JSON.stringify(plans)};let last='';let all=[];let history=[];
const esc=(v)=>String(v??'').replace(/[&<>"']/g,(c)=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
async function call(url,body){const r=await fetch(url,{method:body?'POST':'GET',headers:{'content-type':'application/json','x-csrf':csrf},body:body?JSON.stringify(body):undefined});const j=await r.json();if(!r.ok)throw new Error(j.message);return j;}
function show(entry){last=entry.token;document.getElementById('result').textContent=entry.keyId+' · '+entry.licensee.name+' · '+plans[entry.plan]+' · ใช้ได้ถึง '+(entry.expiresAt??'ตลอดชีพ')+'\\n\\n'+entry.token;document.getElementById('copy').hidden=false;}
function contactCell(r){return [r.contact,r.phone,r.email].filter(Boolean).map(esc).join('<br>')||'<span class="muted">-</span>';}
function render(){const q=document.getElementById('search').value.trim().toLowerCase();const rows=all.filter((r)=>!q||[r.licensee.name,r.facilityCode,r.installationId,r.keyId,r.contact,r.phone,r.email,r.note].some((v)=>String(v??'').toLowerCase().includes(q)));
document.getElementById('rows').innerHTML=rows.map((r)=>'<tr><td>'+esc(r.licensee.name)+(r.facilityCode?'<div class="muted">รหัส '+esc(r.facilityCode)+'</div>':'')+(r.note?'<div class="muted">'+esc(r.note)+'</div>':'')+'</td><td>'+contactCell(r)+'</td><td><code>'+esc(r.installationId)+'</code></td><td><code>'+esc(r.keyId)+'</code></td><td>'+esc(plans[r.plan])+'</td><td>'+esc(r.expiresAt??'ตลอดชีพ')+'</td><td class="'+(r.daysLeft!==null&&r.daysLeft<0?'over':r.daysLeft!==null&&r.daysLeft<=30?'soon':'')+'">'+(r.daysLeft===null?'-':esc(r.daysLeft)+' วัน')+'</td><td>'+esc(r.maxRiders??'ไม่จำกัด')+'</td><td class="actions"><button class="secondary" data-detail="'+esc(r.installationId)+'">ข้อมูลและประวัติ</button><button class="secondary" data-renew="'+esc(r.installationId)+'">ต่ออายุ</button><button class="secondary" data-fix="'+esc(r.keyId)+'">แก้ไข</button><button class="secondary" data-token="'+esc(r.token)+'">คัดลอก key</button><button class="danger" data-revoke="'+esc(r.keyId)+'">ยกเลิก</button></td></tr>').join('')||'<tr><td colspan="9">'+(all.length?'ไม่พบตามที่ค้นหา':'ยังไม่มีลูกค้า')+'</td></tr>';}
async function load(){const {rows,backup}=await call('/api/customers');all=rows;render();
const b=document.getElementById('backupState');b.className=backup.due?'warn':'';b.innerHTML=backup.lastBackupAt?(backup.due?'ไม่ได้สำรองมา '+esc(backup.days)+' วันแล้ว ควรสำรองตอนนี้':'<span class="ok">สำรองล่าสุด '+esc(backup.days)+' วันก่อน</span>')+'<div class="muted">'+esc(new Date(backup.lastBackupAt).toLocaleString('th-TH'))+' ที่ '+esc(backup.lastBackupTo)+'</div>':'ยังไม่เคยสำรองด้วยเครื่องมือนี้ ถ้า private key หาย จะออกหรือต่อ key ให้ลูกค้าเดิมไม่ได้';}
async function openDetail(id){const r=all.find((x)=>x.installationId===id)??{};const {rows}=await call('/api/history?installationId='+encodeURIComponent(id));
document.getElementById('detailTitle').textContent=(r.licensee?.name??rows[0].licensee.name)+' · '+id;const f=document.getElementById('contactForm');f.installationId.value=id;for(const k of ['facilityCode','contact','phone','email','note'])f[k].value=r[k]??'';
document.getElementById('historyRows').innerHTML=rows.map((h)=>'<tr class="'+(h.revoked?'revoked':'')+'"><td><code>'+esc(h.keyId)+'</code></td><td>'+esc(plans[h.plan])+'</td><td>'+esc(h.issuedAt)+'</td><td>'+esc(h.expiresAt??'ตลอดชีพ')+'</td><td>'+esc(h.maxRiders??'ไม่จำกัด')+'</td><td>'+(h.revoked?'ยกเลิกแล้ว':'ใช้งาน')+'</td><td class="actions"><button class="secondary" data-token="'+esc(h.token)+'">คัดลอก key</button>'+(h.revoked?'':'<button class="secondary" data-fix="'+esc(h.keyId)+'">แก้ไข</button>')+'</td></tr>').join('');history=rows;
document.getElementById('detail').showModal();}
function addMonthsJs(d,m){const v=new Date(d+'T00:00:00Z');const day=v.getUTCDate();v.setUTCDate(1);v.setUTCMonth(v.getUTCMonth()+m);const last=new Date(Date.UTC(v.getUTCFullYear(),v.getUTCMonth()+1,0)).getUTCDate();v.setUTCDate(Math.min(day,last));return v.toISOString().slice(0,10);}
function endJs(plan,start){if(!start||plan==='lifetime')return 'ตลอดชีพ';const e=new Date(addMonthsJs(start,plan==='monthly'?1:12)+'T00:00:00Z');e.setUTCDate(e.getUTCDate()-1);return e.toISOString().slice(0,10);}
function fixEnd(){const f=document.getElementById('fixForm');document.getElementById('fixEnd').textContent='key ใหม่ใช้ได้ถึง: '+endJs(f.plan.value,f.start.value);}
async function openFix(keyId){let rows=history.some((h)=>h.keyId===keyId)?history:[];if(!rows.length){const r=all.find((x)=>x.keyId===keyId);rows=(await call('/api/history?installationId='+encodeURIComponent(r.installationId))).rows;}
const k=rows.find((h)=>h.keyId===keyId);const later=rows.filter((h)=>!h.revoked&&h.keyId>=keyId).map((h)=>h.keyId).sort();
const f=document.getElementById('fixForm');f.keyId.value=keyId;f.name.value=k.licensee.name;f.plan.value=k.plan;f.start.value=k.startsAt;f.maxRiders.value=k.maxRiders??'';f.maxDeliveries.value=k.maxDeliveriesPerMonth??'';
document.getElementById('fixTitle').textContent='แก้ไข key '+keyId+' · '+k.installationId;
document.getElementById('fixNote').textContent='ระบบจะออก key ใหม่แทน '+later.join(', ')+(later.length>1?' (key ที่ต่ออายุต่อจาก key นี้ถูกแทนที่ด้วย เพราะนับวันต่อจาก key ที่ผิด)':'')+' แล้วส่ง key ใหม่ให้หน่วยงานวางในหน้า License แทน key เดิม';
fixEnd();document.getElementById('detail').close();document.getElementById('fix').showModal();}
document.getElementById('fixForm').addEventListener('input',fixEnd);
document.getElementById('closeFix').addEventListener('click',()=>document.getElementById('fix').close());
document.getElementById('fixForm').addEventListener('submit',async(e)=>{e.preventDefault();try{const r=await call('/api/correct',Object.fromEntries(new FormData(e.target)));document.getElementById('fix').close();show(r);
alert('ออก key '+r.keyId+' แทน '+r.replaced.join(', ')+' แล้ว\\n\\nถ้าส่ง key เดิมให้หน่วยงานไปแล้ว ให้ใส่บรรทัดนี้ใน platform/src/license/revoked.ts แล้วออกเวอร์ชันใหม่\\n\\n'+r.line);await load();}catch(err){alert(err.message);}});
document.getElementById('search').addEventListener('input',render);
document.getElementById('csv').addEventListener('click',async()=>{const r=await fetch('/api/export.csv',{headers:{'x-csrf':csrf}});if(!r.ok)return alert('ดาวน์โหลดไม่สำเร็จ');const a=document.createElement('a');a.href=URL.createObjectURL(await r.blob());a.download='health-rider-licenses-'+new Date().toISOString().slice(0,10)+'.csv';a.click();URL.revokeObjectURL(a.href);});
document.getElementById('backup').addEventListener('submit',async(e)=>{e.preventDefault();try{const r=await call('/api/backup',Object.fromEntries(new FormData(e.target)));alert('สำรองแล้วที่\\n'+r.folder+'\\n\\n'+r.files.join(', '));await load();}catch(err){alert(err.message);}});
document.getElementById('issue').addEventListener('submit',async(e)=>{e.preventDefault();try{show(await call('/api/issue',Object.fromEntries(new FormData(e.target))));e.target.reset();await load();}catch(err){alert(err.message);}});
document.getElementById('contactForm').addEventListener('submit',async(e)=>{e.preventDefault();try{await call('/api/customer',Object.fromEntries(new FormData(e.target)));document.getElementById('detail').close();await load();}catch(err){alert(err.message);}});
document.getElementById('closeDetail').addEventListener('click',()=>document.getElementById('detail').close());
document.getElementById('copy').addEventListener('click',()=>navigator.clipboard.writeText(last));
document.getElementById('historyRows').addEventListener('click',async(e)=>{const b=e.target.closest('button');if(!b)return;if(b.dataset.token)return navigator.clipboard.writeText(b.dataset.token);if(b.dataset.fix){try{await openFix(b.dataset.fix);}catch(err){alert(err.message);}}});
document.getElementById('rows').addEventListener('click',async(e)=>{const b=e.target.closest('button');if(!b)return;try{
if(b.dataset.token)return navigator.clipboard.writeText(b.dataset.token);
if(b.dataset.detail)return await openDetail(b.dataset.detail);
if(b.dataset.fix){history=[];return await openFix(b.dataset.fix);}
if(b.dataset.renew){const plan=prompt('ต่ออายุเป็นประเภทใด (monthly, yearly, lifetime) เว้นว่าง = ประเภทเดิม','');if(plan===null)return;show(await call('/api/renew',{installationId:b.dataset.renew,plan:plan||undefined}));}
if(b.dataset.revoke){if(!confirm('ยกเลิก key '+b.dataset.revoke+' ?'))return;const r=await call('/api/revoke',{keyId:b.dataset.revoke});alert('ยกเลิกแล้ว ใส่บรรทัดนี้ใน platform/src/license/revoked.ts แล้วออกเวอร์ชันใหม่\\n\\n'+r.line);}
await load();}catch(err){alert(err.message);}});
load();
</script></body></html>`;
}

function serve(files, port) {
  if (!existsSync(files.privateKey)) fail(`ไม่พบ private key ที่ ${files.privateKey} รัน keygen ก่อน`);
  const csrf = randomBytes(24).toString('hex');
  const hosts = new Set([`127.0.0.1:${port}`, `localhost:${port}`]);
  const server = createServer(async (request, response) => {
    const send = (status, body, type = 'application/json; charset=utf-8') => {
      response.writeHead(status, { 'content-type': type, 'cache-control': 'no-store', 'x-frame-options': 'DENY' });
      response.end(typeof body === 'string' ? body : JSON.stringify(body));
    };
    // Only this computer's own browser, on this exact address: refuses other hosts and DNS rebinding.
    if (!hosts.has(request.headers.host ?? '')) return send(403, { message: 'forbidden' });
    const url = new URL(request.url ?? '/', `http://${request.headers.host}`);
    if (request.method === 'GET' && url.pathname === '/') return send(200, page(csrf), 'text/html; charset=utf-8');
    if (request.headers['x-csrf'] !== csrf) return send(403, { message: 'เปิดหน้านี้ใหม่แล้วลองอีกครั้ง' });
    try {
      if (request.method === 'GET' && url.pathname === '/api/customers') return send(200, { rows: customers(files), backup: backupStatus(files) });
      if (request.method === 'GET' && url.pathname === '/api/history') return send(200, { rows: history(files, url.searchParams.get('installationId')) });
      if (request.method === 'GET' && url.pathname === '/api/export.csv') return send(200, exportCsv(files), 'text/csv; charset=utf-8');
      let raw = '';
      for await (const chunk of request) raw += chunk;
      const body = raw ? JSON.parse(raw) : {};
      if (request.method === 'POST' && url.pathname === '/api/issue') return send(200, issue(files, body));
      if (request.method === 'POST' && url.pathname === '/api/renew') return send(200, renew(files, body.installationId, { plan: body.plan }));
      if (request.method === 'POST' && url.pathname === '/api/revoke') return send(200, revoke(files, body.keyId));
      if (request.method === 'POST' && url.pathname === '/api/correct') {
        return send(200, correct(files, body.keyId, { name: body.name, plan: body.plan, start: body.start, maxRiders: body.maxRiders ?? '', maxDeliveries: body.maxDeliveries ?? '' }));
      }
      if (request.method === 'POST' && url.pathname === '/api/customer') return send(200, setCustomer(files, body.installationId, body));
      if (request.method === 'POST' && url.pathname === '/api/backup') return send(200, backup(files, body.to));
      return send(404, { message: 'ไม่พบ' });
    } catch (error) {
      return send(error instanceof ToolError ? 422 : 500, { message: error instanceof Error ? error.message : String(error) });
    }
  });
  server.listen(port, '127.0.0.1', () => console.log(`เปิด http://127.0.0.1:${port} ในเบราว์เซอร์ของเครื่องนี้ (กด Ctrl+C เพื่อปิด)`));
}

const usage = `ใช้งาน: node license-tool/hr-license.mjs <คำสั่ง> [ตัวเลือก]

  keygen                         สร้างกุญแจ (ครั้งเดียว)
  serve  [--port 4800]           เปิดหน้าจัดการ key ในเบราว์เซอร์ของเครื่องนี้
  issue  --name "โรงพยาบาล..." --installation HR-XXXX-XXXX-XXXX --plan monthly|yearly|lifetime
         [--start YYYY-MM-DD] [--max-riders 30] [--max-deliveries 500]
         [--facility-code EA1109300] [--contact "ชื่อผู้ติดต่อ"] [--phone 08x-xxx-xxxx] [--email a@b.c] [--note "..."]
  renew  <รหัสเครื่อง> [--plan ...] [--max-riders ...] [--max-deliveries ...]
  correct <เลขที่ key> [--plan ...] [--start YYYY-MM-DD] [--name ...] [--max-riders ...] [--max-deliveries ...]
         แก้ key ที่ออกผิด: ออก key ใหม่แทน key นี้และ key ที่ต่ออายุต่อจากมัน (ค่าที่ไม่ระบุใช้ค่าเดิม)
  revoke <เลขที่ key>
  list                           แสดงลูกค้าเรียงตามวันหมดอายุ
  customer <รหัสเครื่อง> [--facility-code ...] [--contact ...] [--phone ...] [--email ...] [--note ...]   แก้ข้อมูลติดต่อ
  history  <รหัสเครื่อง>          key ทุกตัวที่เครื่องนี้เคยได้ รวมที่ยกเลิกแล้ว
  export   [--out ไฟล์.csv]       ส่งออก key ทุกตัวพร้อมข้อมูลติดต่อเป็น CSV (เปิดใน Excel ได้)
  backup   --to <โฟลเดอร์>        สำรองโฟลเดอร์กุญแจไปไว้ที่อื่น เช่น ไดรฟ์ USB
  verify <token key>

ทุกคำสั่งรับ --dir <โฟลเดอร์กุญแจ> (ค่าเริ่มต้น ~/.health-rider-license หรือ HR_LICENSE_DIR)`;

function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      dir: { type: 'string' }, name: { type: 'string' }, installation: { type: 'string' }, plan: { type: 'string' }, start: { type: 'string' },
      'max-riders': { type: 'string' }, 'max-deliveries': { type: 'string' }, port: { type: 'string' },
      'facility-code': { type: 'string' }, contact: { type: 'string' }, phone: { type: 'string' }, email: { type: 'string' }, note: { type: 'string' }, out: { type: 'string' }, to: { type: 'string' },
    },
  });
  const files = paths(values.dir);
  const [command, argument] = positionals;
  const limits = { maxRiders: values['max-riders'], maxDeliveries: values['max-deliveries'] };
  const contact = { facilityCode: values['facility-code'], contact: values.contact, phone: values.phone, email: values.email, note: values.note };
  if (command === 'keygen') {
    const made = keygen(files);
    console.log(`สร้างกุญแจแล้วที่ ${made.root}`);
    console.log('สำรองโฟลเดอร์นี้ไว้อย่างน้อย 2 ที่ ถ้า private key หาย จะออกหรือต่อ key ให้ลูกค้าเดิมไม่ได้');
    console.log('\nใส่ public key นี้ใน platform/src/license/public-key.ts แล้วออกเวอร์ชันใหม่:');
    return console.log(`export const licensePublicKey = '${made.publicKey}';`);
  }
  if (command === 'serve') return serve(files, Number(values.port ?? 4800));
  if (command === 'issue') return printKey(issue(files, { name: values.name, installationId: values.installation, plan: values.plan, start: values.start, ...limits, ...contact }));
  if (command === 'renew') return argument ? printKey(renew(files, argument, { plan: values.plan, ...limits })) : fail('ระบุรหัสเครื่อง');
  if (command === 'correct') {
    if (!argument) fail('ระบุเลขที่ key ที่ออกผิด');
    const fixed = correct(files, argument, { name: values.name, plan: values.plan, start: values.start, ...limits });
    console.log(`แทนที่ ${fixed.replaced.join(', ')} แล้ว ถ้าส่ง key เดิมให้ลูกค้าไปแล้ว ให้ใส่บรรทัดนี้ใน platform/src/license/revoked.ts แล้วออกเวอร์ชันใหม่:\n${fixed.line}`);
    return printKey(fixed);
  }
  if (command === 'revoke') {
    if (!argument) fail('ระบุเลขที่ key');
    const { keyId, line } = revoke(files, argument);
    console.log(`ยกเลิก ${keyId} แล้ว ใส่บรรทัดนี้ใน platform/src/license/revoked.ts แล้วออกเวอร์ชันใหม่:\n${line}`);
    return;
  }
  if (command === 'list') {
    const rows = customers(files);
    if (rows.length === 0) console.log('ยังไม่มีลูกค้า');
    for (const row of rows) {
      const flag = row.daysLeft === null ? '' : row.daysLeft < 0 ? '  ← หมดแล้ว' : row.daysLeft <= 30 ? '  ← ใกล้หมด' : '';
      const reach = [row.contact, row.phone, row.email].filter(Boolean).join(' ');
      console.log(`${row.keyId}\t${row.licensee.name}${row.facilityCode ? ` (${row.facilityCode})` : ''}\t${row.installationId}\t${plans[row.plan]}\t${row.expiresAt ?? 'ตลอดชีพ'}\tไรเดอร์ ${row.maxRiders ?? 'ไม่จำกัด'}${reach ? `\t${reach}` : ''}${flag}`);
    }
    const saved = backupStatus(files);
    if (saved.due) console.log(saved.lastBackupAt ? `\nไม่ได้สำรองโฟลเดอร์กุญแจมา ${saved.days} วันแล้ว รัน: backup --to <โฟลเดอร์>` : '\nยังไม่เคยสำรองโฟลเดอร์กุญแจ รัน: backup --to <โฟลเดอร์>');
    return;
  }
  if (command === 'customer') {
    if (!argument) fail('ระบุรหัสเครื่อง');
    const saved = setCustomer(files, argument, contact);
    return console.log(`บันทึกข้อมูลติดต่อของ ${saved.installationId} แล้ว: ${contactFields.map((field) => saved[field]).filter(Boolean).join(' · ') || '(ว่าง)'}`);
  }
  if (command === 'history') {
    if (!argument) fail('ระบุรหัสเครื่อง');
    for (const row of history(files, argument)) {
      console.log(`${row.keyId}\t${plans[row.plan]}\tออก ${row.issuedAt}\tถึง ${row.expiresAt ?? 'ตลอดชีพ'}\tไรเดอร์ ${row.maxRiders ?? 'ไม่จำกัด'}${row.revoked ? '\tยกเลิกแล้ว' : ''}`);
    }
    return;
  }
  if (command === 'export') {
    const csv = exportCsv(files);
    if (!values.out) return process.stdout.write(csv);
    writeFileSync(values.out, csv);
    return console.log(`บันทึก ${path.resolve(values.out)} แล้ว`);
  }
  if (command === 'backup') {
    const saved = backup(files, values.to);
    return console.log(`สำรองแล้วที่ ${saved.folder}\n  ${saved.files.join(', ')}\nไฟล์สำรองมี private key เก็บไว้ในที่ที่คนอื่นเข้าไม่ถึง`);
  }
  if (command === 'verify') {
    if (!argument) fail('ระบุ token key');
    const body = check(files, argument);
    return console.log(`ถูกต้อง: ${body.keyId} ของ ${body.licensee?.name} เครื่อง ${body.installationId}`);
  }
  console.log(usage);
}

// Run as a command (not imported by tests). pathToFileURL gives file:///C:/... on Windows, which a plain
// `file://${path}` does not.
if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  try {
    main();
  } catch (error) {
    if (!(error instanceof ToolError)) throw error;
    console.error(`ผิดพลาด: ${error.message}`);
    process.exit(1);
  }
}
