import { beforeEach, expect, test, vi } from 'vitest';
import { NextRequest } from 'next/server';

const { attemptFindMany, requestFindMany, rateFindMany, groupBy, currentSession, centreFindMany, hosCentres } = vi.hoisted(() => ({
  attemptFindMany: vi.fn(), requestFindMany: vi.fn(), rateFindMany: vi.fn(), groupBy: vi.fn(), currentSession: vi.fn(), centreFindMany: vi.fn(), hosCentres: vi.fn(),
}));
vi.mock('@/auth/current-session', () => ({ getSessionFromRequest: currentSession }));
vi.mock('@/domain/delivery/backfill-insurance-right', () => ({ backfillInsuranceRights: vi.fn(async () => 0) }));
vi.mock('@/lib/db', () => ({ db: { deliveryAttempt: { findMany: attemptFindMany, groupBy }, deliveryRequest: { findMany: requestFindMany }, serviceRate: { findMany: rateFindMany }, healthCenter: { findMany: centreFindMany } } }));
vi.mock('@/hos/village-health-centers', async (original) => ({ ...(await original<typeof import('@/hos/village-health-centers')>()), hosVillageHealthCenters: hosCentres }));

const as = (role: string) => currentSession.mockResolvedValue({ id: `${role}-1`, role, displayName: role });
const get = (path: string) => new NextRequest(`http://localhost${path}`);
const zone = { id: 'Z1', subdistrictCode: '440801', subdistrictName: 'ตำบลเอ', displayName: 'หมู่ 1' };
const rider = { id: 'R1', displayName: 'ไรเดอร์หนึ่ง', riderProfile: { riderCode: 'R-01', employmentCategory: 'external' } };

beforeEach(() => {
  vi.clearAllMocks();
  requestFindMany.mockResolvedValue([{ createdAt: new Date('2026-10-01T03:00:00Z'), deliveryZone: zone }]);
  rateFindMany.mockResolvedValue([]);
  centreFindMany.mockResolvedValue([]);
  hosCentres.mockResolvedValue(new Map());
  groupBy.mockResolvedValue([{ status: 'prepared', _count: { _all: 4 } }]);
  attemptFindMany.mockResolvedValue([
    { id: 'ATTEMPT0ABC12', claimedAt: new Date('2026-10-01T04:00:00Z'), pickedUpAt: new Date('2026-10-01T04:10:00Z'), deliveredAt: new Date('2026-10-01T04:40:00Z'), failedAt: null, returnedAt: null, failureReason: null, rider, deliveryRequest: { createdAt: new Date('2026-10-01T02:00:00Z'), rateSatang: 3500, deliveryZone: zone } },
  ]);
});

test('each report is limited to the roles it serves', async () => {
  const pharmacy = (await import('@/app/api/reports/pharmacy/route')).GET;
  const delivery = (await import('@/app/api/reports/delivery/route')).GET;
  const fees = (await import('@/app/api/reports/fees/route')).GET;
  const district = (await import('@/app/api/reports/district/route')).GET;
  const allowed: Record<string, string[]> = { pharmacy: ['pharmacy', 'admin'], delivery: ['pharmacy', 'coordinator', 'admin'], fees: ['admin'], district: ['pharmacy', 'admin'] };
  const routes = { pharmacy, delivery, fees, district };
  for (const role of ['pharmacy', 'coordinator', 'admin', 'rider', 'auditor']) {
    as(role);
    for (const [name, route] of Object.entries(routes)) {
      const status = (await route(get(`/api/reports/${name}?from=2026-10-01&to=2026-10-02`))).status;
      expect([name, role, status]).toEqual([name, role, allowed[name].includes(role) ? 200 : 403]);
    }
  }
});

test('the pharmacy report counts confirmations, outcomes and open work', async () => {
  as('pharmacy');
  const { GET } = await import('@/app/api/reports/pharmacy/route');
  const body = await (await GET(get('/api/reports/pharmacy?from=2026-10-01&to=2026-10-01'))).json();
  expect(body.totals).toEqual({ confirmed: 1, delivered: 1, failed: 0, returned: 0, successRate: 100 });
  expect(body.backlog).toEqual({ prepared: 4, claimed: 0, in_transit: 0, return_required: 0, sync_review: 0 });
});

test('the pharmacy report summarises by insurance right and filters to one right', async () => {
  as('pharmacy');
  requestFindMany.mockResolvedValue([
    { createdAt: new Date('2026-10-01T03:00:00Z'), deliveryZone: zone, insuranceGroup: 'uc', pttype: '10', pttypeName: 'UC ในเขต' },
    { createdAt: new Date('2026-10-01T03:00:00Z'), deliveryZone: zone, insuranceGroup: 'ofc', pttype: '11', pttypeName: 'ข้าราชการ' },
    { createdAt: new Date('2026-10-01T03:00:00Z'), deliveryZone: zone, insuranceGroup: 'unknown', pttype: null, pttypeName: null },
  ]);
  attemptFindMany.mockResolvedValue([
    { deliveredAt: new Date('2026-10-01T04:40:00Z'), failedAt: null, returnedAt: null, failureReason: null, deliveryRequest: { deliveryZone: zone, insuranceGroup: 'uc', pttype: '10', pttypeName: 'UC ในเขต' } },
  ]);
  const { GET } = await import('@/app/api/reports/pharmacy/route');
  const all = await (await GET(get('/api/reports/pharmacy?from=2026-10-01&to=2026-10-01'))).json();
  expect(all.byInsuranceGroup.map((row: { group: string; confirmed: number; delivered: number; share: number }) => [row.group, row.confirmed, row.delivered, row.share]))
    .toEqual([['uc', 1, 1, 33], ['ofc', 1, 0, 33], ['unknown', 1, 0, 33]]);
  expect(all.byInsuranceRight.map((row: { pttype: string | null; name: string }) => [row.pttype, row.name]))
    .toEqual([['10', 'UC ในเขต'], ['11', 'ข้าราชการ'], [null, 'ไม่ทราบสิทธิ']]);

  const uc = await (await GET(get('/api/reports/pharmacy?from=2026-10-01&to=2026-10-01&right=uc'))).json();
  expect(uc.totals).toMatchObject({ confirmed: 1, delivered: 1 });
  expect(uc.byInsuranceGroup).toHaveLength(3);
  expect(groupBy).toHaveBeenLastCalledWith(expect.objectContaining({ where: expect.objectContaining({ deliveryRequest: { insuranceGroup: 'uc' } }) }));

  const csv = await (await GET(get('/api/reports/pharmacy?from=2026-10-01&to=2026-10-01&format=csv'))).text();
  expect(csv).toContain('10,UC ในเขต,UC บัตรทอง,1,1,0,0,33');
  expect((await GET(get('/api/reports/pharmacy?right=nope'))).status).toBe(422);
});

test('the fee report downloads as a CSV of baht amounts without patient details', async () => {
  as('admin');
  const { GET } = await import('@/app/api/reports/fees/route');
  const response = await GET(get('/api/reports/fees?from=2026-10-01&to=2026-10-31&format=csv'));
  expect(response.headers.get('content-type')).toBe('text/csv; charset=utf-8');
  expect(response.headers.get('content-disposition')).toBe('attachment; filename="rider-fees-2026-10-01-2026-10-31.csv"');
  const csv = await response.text();
  expect(csv).toContain('R-01,ไรเดอร์หนึ่ง,ไรเดอร์ภายนอก,1,35.00,0');
  expect(csv).toContain('2026-10-01,R-01,ไรเดอร์หนึ่ง,0ABC12,440801,หมู่ 1,35.00');
});

test('a bad range is rejected before reading the database', async () => {
  as('admin');
  const { GET } = await import('@/app/api/reports/delivery/route');
  expect((await GET(get('/api/reports/delivery?from=2026-10-09&to=2026-10-01'))).status).toBe(422);
  expect(attemptFindMany).not.toHaveBeenCalled();
});

test('a delivered job with no price yet takes its subdistrict rate', async () => {
  as('admin');
  attemptFindMany.mockResolvedValueOnce([
    { id: 'ATTEMPT0XYZ99', deliveredAt: new Date('2026-10-14T04:40:00Z'), rider, deliveryRequest: { createdAt: new Date('2026-10-14T02:00:00Z'), rateSatang: null, deliveryZone: zone } },
  ]);
  rateFindMany.mockResolvedValueOnce([{ subdistrictCode: '440801', deliveryZoneId: null, rateSatang: 4000, effectiveFrom: new Date('2026-10-15T00:00:00Z'), createdAt: new Date() }]);
  const { GET } = await import('@/app/api/reports/fees/route');
  const body = await (await GET(get('/api/reports/fees?from=2026-10-01&to=2026-10-31'))).json();
  expect(body.totals).toEqual({ deliveries: 1, totalSatang: 4000, unpriced: 0, backfilled: 1 });
});

test('a coordinator opens one rider’s jobs in the range, latest first, twenty per page', async () => {
  currentSession.mockResolvedValue({ id: 'coordinator-1', role: 'coordinator', displayName: 'C', healthCenter: 'รพ.สต.ปลาโหล' });
  const { db } = await import('@/lib/db');
  (db as unknown as { user: { findUnique: ReturnType<typeof vi.fn> } }).user = { findUnique: vi.fn().mockResolvedValue({ id: 'R1', displayName: 'ไรเดอร์หนึ่ง', healthCenter: 'รพ.สต.ปลาโหล', riderProfile: { riderCode: 'R-01' } }) };
  const job = (id: string, deliveredAt: string | null, failedAt: string | null) => ({
    id, status: deliveredAt ? 'delivered' : 'return_required', claimedAt: new Date('2026-10-01T01:00:00Z'), pickedUpAt: new Date('2026-10-01T01:10:00Z'),
    deliveredAt: deliveredAt && new Date(deliveredAt), failedAt: failedAt && new Date(failedAt), failureReason: failedAt ? 'recipient_unavailable' : null,
    evidence: deliveredAt ? { id: 'E' } : null, deliveryRequest: { hn: 'HN', patientName: 'ผู้ป่วย', deliveryZone: { displayName: 'หมู่ 1' } },
  });
  attemptFindMany.mockResolvedValueOnce([job('ATTEMPT0000A1', '2026-10-01T01:40:00Z', null), job('ATTEMPT0000B2', null, '2026-10-02T03:00:00Z')]);
  const { GET } = await import('@/app/api/reports/delivery/rider/route');
  const body = await (await GET(get('/api/reports/delivery/rider?riderId=R1&from=2026-10-01&to=2026-10-02'))).json();

  expect(attemptFindMany.mock.calls.at(-1)![0].where.AND).toEqual([expect.objectContaining({ riderId: 'R1' }), { rider: { healthCenter: 'รพ.สต.ปลาโหล' } }]);
  expect(body).toMatchObject({ rider: { id: 'R1', riderCode: 'R-01' }, page: 1, pages: 1, total: 2 });
  expect(body.items.map((item: { packageCode: string }) => item.packageCode)).toEqual(['0000B2', '0000A1']);
  expect(body.items[1]).toMatchObject({ minutes: 30, hasEvidence: true });

  // A rider from another รพ.สต. is not found for this coordinator.
  currentSession.mockResolvedValue({ id: 'coordinator-2', role: 'coordinator', displayName: 'C', healthCenter: 'รพ.สต.คำบิด' });
  expect((await GET(get('/api/reports/delivery/rider?riderId=R1'))).status).toBe(404);
  as('rider');
  expect((await GET(get('/api/reports/delivery/rider?riderId=R1'))).status).toBe(403);
});

test('the district report bills each health centre and lists every delivered job', async () => {
  as('pharmacy');
  const request = (name: string, hn: string, healthCenter: { name: string; hospcode: string | null } | null, rateSatang: number | null) => ({
    createdAt: new Date('2026-10-02T02:47:19Z'), hn, patientName: name, hosVisitNumber: `VN-${hn}`, rateSatang, insuranceGroup: 'uc', pttype: '10', pttypeName: 'UC ในเขต',
    deliveryZone: { ...zone, healthCenter },
  });
  attemptFindMany.mockResolvedValueOnce([
    { id: 'ATTEMPT0AAAA1', deliveredAt: new Date('2026-10-02T05:00:00Z'), rider, deliveryRequest: request('ไพสาร บูระพา', '600072296', { name: 'รพ.สต.ปลาโหล', hospcode: '03813' }, 4000) },
    { id: 'ATTEMPT0BBBB2', deliveredAt: new Date('2026-10-02T06:00:00Z'), rider, deliveryRequest: request('ตุ่น ธุรารัตน์', '480037373', null, null) },
  ]);
  rateFindMany.mockResolvedValueOnce([{ subdistrictCode: '440801', deliveryZoneId: null, rateSatang: 3500, effectiveFrom: new Date('2026-09-01T00:00:00Z'), createdAt: new Date() }]);
  const { GET } = await import('@/app/api/reports/district/route');
  const body = await (await GET(get('/api/reports/district?from=2026-10-01&to=2026-10-31'))).json();
  expect(body.period).toBe('ประจำเดือน ตุลาคม 2569');
  expect(body.totals).toMatchObject({ deliveries: 2, totalSatang: 7500, unpriced: 0 });
  expect(body.byHealthCenter.map((row: { name: string; hospcode: string | null; deliveries: number; totalSatang: number }) => [row.name, row.hospcode, row.deliveries, row.totalSatang]))
    .toEqual([['รพ.สต.ปลาโหล', '03813', 1, 4000], ['ไม่ระบุ รพ.สต.', null, 1, 3500]]);
  expect(body.byHealthCenter[0].lines[0]).toMatchObject({ patientName: 'ไพสาร บูระพา', orderedDate: '02/10/2569', orderedTime: '09:47:19', deliveryCode: '0AAAA1', visitNumber: 'VN-600072296', hn: '600072296', rider: 'ไรเดอร์หนึ่ง', insurance: 'UC ในเขต' });

  attemptFindMany.mockResolvedValueOnce([
    { id: 'ATTEMPT0AAAA1', deliveredAt: new Date('2026-10-02T05:00:00Z'), rider, deliveryRequest: request('ไพสาร บูระพา', '600072296', { name: 'รพ.สต.ปลาโหล', hospcode: '03813' }, 4000) },
  ]);
  const csv = await (await GET(get('/api/reports/district?from=2026-10-01&to=2026-10-31&format=csv'))).text();
  expect(csv).toContain('1,รพ.สต.ปลาโหล,03813,1,1,40.00,0');
  expect(csv).toContain('รพ.สต.ปลาโหล,1,ไพสาร บูระพา,02/10/2569,09:47:19,0AAAA1,VN-600072296,600072296,ไรเดอร์หนึ่ง,40.00,UC ในเขต,UC บัตรทอง');
});

test('a zone admin has not tied to a รพ.สต. takes the one HOSxP maps its village to, with the hospcode from settings', async () => {
  as('admin');
  hosCentres.mockResolvedValueOnce(new Map([['440801/3', 'รพ.สต.คำบิด']]));
  centreFindMany.mockResolvedValueOnce([{ name: 'รพ.สต.คำบิด', hospcode: '03814' }]);
  const request = (villageCode: string) => ({
    createdAt: new Date('2026-10-02T02:00:00Z'), hn: '1', patientName: 'ผู้ป่วย', hosVisitNumber: null, rateSatang: 1500, insuranceGroup: 'uc', pttype: null, pttypeName: null,
    deliveryZone: { ...zone, villageCode, healthCenter: null },
  });
  attemptFindMany.mockResolvedValueOnce([
    { id: 'ATTEMPT0AAAA1', deliveredAt: new Date('2026-10-02T05:00:00Z'), rider, deliveryRequest: request('3') },
    { id: 'ATTEMPT0BBBB2', deliveredAt: new Date('2026-10-02T05:00:00Z'), rider, deliveryRequest: request('9') },
  ]);
  const { GET } = await import('@/app/api/reports/district/route');
  const body = await (await GET(get('/api/reports/district?from=2026-10-01&to=2026-10-31'))).json();
  expect(body.byHealthCenter.map((row: { name: string; hospcode: string | null; deliveries: number }) => [row.name, row.hospcode, row.deliveries]))
    .toEqual([['รพ.สต.คำบิด', '03814', 1], ['ไม่ระบุ รพ.สต.', null, 1]]);
});
