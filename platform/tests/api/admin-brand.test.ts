import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { NextRequest } from 'next/server';

const { findSetting, upsertSetting, createAudit, currentSession } = vi.hoisted(() => ({
  findSetting: vi.fn(), upsertSetting: vi.fn(), createAudit: vi.fn(), currentSession: vi.fn(),
}));
const tx = { systemSetting: { findUnique: findSetting, upsert: upsertSetting }, auditEvent: { create: createAudit } };

vi.mock('@/auth/current-session', () => ({ getSessionFromRequest: currentSession }));
vi.mock('@/license/license-store', () => ({ currentLicenseState: async () => ({ license: null }) }));
vi.mock('@/lib/db', () => ({
  db: { systemSetting: { findUnique: findSetting, upsert: upsertSetting }, $transaction: (work: (client: typeof tx) => Promise<unknown>) => work(tx) },
}));

const admin = { id: 'admin-1', role: 'admin', displayName: 'ผู้ดูแล' };
const form = { appName: 'ส่งยาดี', hospitalName: 'โรงพยาบาลตัวอย่าง', hospitalShortName: 'รพ.ตัวอย่าง', mascotName: 'น้องส่งยา', theme: { primary: '#1d4ed8', navy: '#0f1f3d', accent: '#c2410c' } };
// The 8-byte PNG signature plus a few bytes is enough for the upload check.
const png = `data:image/png;base64,${Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]).toString('base64')}`;
let storage = '';

function request(url: string, method: string, body?: unknown) {
  return new NextRequest(`http://localhost${url}`, { method, body: body === undefined ? undefined : JSON.stringify(body) });
}

beforeEach(() => {
  vi.clearAllMocks();
  storage = mkdtempSync(path.join(tmpdir(), 'brand-'));
  vi.stubEnv('EVIDENCE_STORAGE_PATH', storage);
  let saved: unknown = null;
  findSetting.mockImplementation(async () => (saved ? { value: saved } : null));
  upsertSetting.mockImplementation(async ({ create }) => {
    saved = create.value;
    return create;
  });
});

afterEach(() => {
  rmSync(storage, { recursive: true, force: true });
  vi.unstubAllEnvs();
});

test('only admins can change the brand', async () => {
  const { GET, PUT } = await import('@/app/api/admin/brand/route');
  currentSession.mockResolvedValue({ ...admin, role: 'pharmacy' });
  expect((await GET(request('/api/admin/brand', 'GET'))).status).toBe(403);
  expect((await PUT(request('/api/admin/brand', 'PUT', form))).status).toBe(403);
  expect(upsertSetting).not.toHaveBeenCalled();
});

test('saves names and theme, audited, and reads them back', async () => {
  const { GET, PUT } = await import('@/app/api/admin/brand/route');
  currentSession.mockResolvedValue(admin);

  const response = await PUT(request('/api/admin/brand', 'PUT', form));
  expect(response.status).toBe(200);
  expect((await response.json()).brand).toMatchObject(form);
  expect(createAudit.mock.calls[0]?.[0].data).toMatchObject({ action: 'system_setting.updated', auditableId: 'brand', newValues: form });

  const body = await (await GET(request('/api/admin/brand', 'GET'))).json();
  expect(body.brand).toMatchObject(form);
  expect(body.presets.length).toBeGreaterThan(1);
});

test('refuses a missing name or a bad colour', async () => {
  const { PUT } = await import('@/app/api/admin/brand/route');
  currentSession.mockResolvedValue(admin);
  const response = await PUT(request('/api/admin/brand', 'PUT', { ...form, theme: { ...form.theme, primary: 'blue' } }));
  expect(response.status).toBe(422);
  expect(upsertSetting).not.toHaveBeenCalled();
});

test('uploads a mascot anyone can load, and removes it again', async () => {
  const { PUT, DELETE } = await import('@/app/api/admin/brand/mascot/route');
  const { GET } = await import('@/app/api/brand/mascot/[kind]/route');
  currentSession.mockResolvedValue(admin);

  const uploaded = await (await PUT(request('/api/admin/brand/mascot', 'PUT', { full: png }))).json();
  expect(uploaded.brand.mascot).toEqual({ full: expect.any(Number), face: null });

  const picture = await GET(request('/api/brand/mascot/full', 'GET'), { params: Promise.resolve({ kind: 'full' }) });
  expect(picture.status).toBe(200);
  expect(picture.headers.get('content-type')).toBe('image/png');
  expect((await GET(request('/api/brand/mascot/face', 'GET'), { params: Promise.resolve({ kind: 'face' }) })).status).toBe(404);
  expect((await GET(request('/api/brand/mascot/x', 'GET'), { params: Promise.resolve({ kind: '../x' }) })).status).toBe(404);

  const removed = await (await DELETE(request('/api/admin/brand/mascot', 'DELETE'))).json();
  expect(removed.brand.mascot).toEqual({ full: null, face: null });
  expect((await GET(request('/api/brand/mascot/full', 'GET'), { params: Promise.resolve({ kind: 'full' }) })).status).toBe(404);
});

test('refuses a mascot that is not a PNG', async () => {
  const { PUT } = await import('@/app/api/admin/brand/mascot/route');
  currentSession.mockResolvedValue(admin);
  const response = await PUT(request('/api/admin/brand/mascot', 'PUT', { full: 'data:image/png;base64,aGVsbG8=' }));
  expect(response.status).toBe(422);
  expect((await response.json()).message).toBe('รูปมาสคอตต้องเป็นไฟล์ PNG');
});
