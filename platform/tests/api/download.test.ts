import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { NextRequest } from 'next/server';

const { findSetting, upsertSetting, deleteSettings, createAudit, currentSession } = vi.hoisted(() => ({
  findSetting: vi.fn(), upsertSetting: vi.fn(), deleteSettings: vi.fn(), createAudit: vi.fn(), currentSession: vi.fn(),
}));
const settings = { findUnique: findSetting, upsert: upsertSetting, deleteMany: deleteSettings };
const tx = { systemSetting: settings, auditEvent: { create: createAudit } };

vi.mock('@/auth/current-session', () => ({ getSessionFromRequest: currentSession }));
vi.mock('@/lib/db', () => ({ db: { systemSetting: settings, $transaction: (work: (client: typeof tx) => Promise<unknown>) => work(tx) } }));

const admin = { id: 'admin-1', role: 'admin', displayName: 'ผู้ดูแล' };
let folder = '';

function adminRequest(method: string, body?: unknown) {
  return new NextRequest('http://localhost/api/admin/download', { method, body: body === undefined ? undefined : JSON.stringify(body) });
}

function download(code: string, address = '203.0.113.5') {
  return new NextRequest('http://localhost/api/download', {
    method: 'POST', body: new URLSearchParams({ code }),
    headers: { 'content-type': 'application/x-www-form-urlencoded', 'x-forwarded-for': address },
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  currentSession.mockResolvedValue(admin);
  folder = mkdtempSync(path.join(tmpdir(), 'installer-'));
  writeFileSync(path.join(folder, 'health-rider-v1.19.0.zip'), 'PK fake zip');
  vi.stubEnv('INSTALLER_PATH', folder);
  let saved: unknown = null;
  findSetting.mockImplementation(async () => (saved ? { value: saved } : null));
  upsertSetting.mockImplementation(async ({ create }) => {
    saved = create.value;
    return create;
  });
  deleteSettings.mockImplementation(async () => {
    saved = null;
    return { count: 1 };
  });
});

afterEach(() => {
  rmSync(folder, { recursive: true, force: true });
  vi.unstubAllEnvs();
});

test('only admins set the download code, and only its hash is kept', async () => {
  const { GET, PUT } = await import('@/app/api/admin/download/route');
  currentSession.mockResolvedValue({ ...admin, role: 'pharmacy' });
  expect((await PUT(adminRequest('PUT', { code: 'secret-123' }))).status).toBe(403);

  currentSession.mockResolvedValue(admin);
  expect((await PUT(adminRequest('PUT', { code: '123' }))).status).toBe(422);
  const saved = await (await PUT(adminRequest('PUT', { code: 'secret-123' }))).json();
  expect(saved).toEqual({ codeSet: true, file: { name: 'health-rider-v1.19.0.zip', size: 11 } });
  expect(JSON.stringify(upsertSetting.mock.calls[0][0])).not.toContain('secret-123');
  expect(JSON.stringify(createAudit.mock.calls)).not.toContain('secret-123');
  expect((await (await GET(adminRequest('GET'))).json()).codeSet).toBe(true);
});

test('the right code downloads the installer; a wrong or missing code goes back to the page', async () => {
  const { PUT, DELETE } = await import('@/app/api/admin/download/route');
  const { POST } = await import('@/app/api/download/route');

  let response = await POST(download('anything'));
  expect(response.status).toBe(303);
  expect(response.headers.get('location')).toBe('/download?error=code');

  await PUT(adminRequest('PUT', { code: 'secret-123' }));
  expect((await POST(download('wrong-code'))).headers.get('location')).toMatch(/error=code$/);
  response = await POST(download(' secret-123 '));
  expect(response.status).toBe(200);
  expect(response.headers.get('content-disposition')).toBe('attachment; filename="health-rider-v1.19.0.zip"');
  expect(await response.text()).toBe('PK fake zip');

  // Turning downloads off makes the old code useless.
  await DELETE(adminRequest('DELETE'));
  expect((await POST(download('secret-123'))).headers.get('location')).toMatch(/error=code$/);
});

test('ten wrong codes from one address wait 15 minutes', async () => {
  const { PUT } = await import('@/app/api/admin/download/route');
  const { POST } = await import('@/app/api/download/route');
  await PUT(adminRequest('PUT', { code: 'secret-123' }));
  for (let attempt = 0; attempt < 10; attempt += 1) await POST(download('wrong-code', '198.51.100.9'));
  expect((await POST(download('secret-123', '198.51.100.9'))).headers.get('location')).toMatch(/error=wait$/);
  expect((await POST(download('secret-123', '198.51.100.10'))).status).toBe(200);
});

test('the licensed edition has no installer download', async () => {
  const { GET, PUT } = await import('@/app/api/admin/download/route');
  const { POST } = await import('@/app/api/download/route');
  await PUT(adminRequest('PUT', { code: 'secret-123' }));
  vi.stubEnv('HEALTH_RIDER_EDITION', 'licensed');

  expect((await GET(adminRequest('GET'))).status).toBe(404);
  expect((await PUT(adminRequest('PUT', { code: 'other-456' }))).status).toBe(404);
  const response = await POST(download('secret-123'));
  expect(response.status).toBe(404);
  expect(response.headers.get('content-type')).not.toContain('zip');
});
