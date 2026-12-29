import { bangkokDateString, startOfBangkokDay } from '@/lib/time';
import { shortCode } from '@/lib/labels';
import { insuranceGroupLabels, insuranceGroupParam, insuranceGroups, insuranceLabel, type InsuranceGroup } from '@/domain/delivery/insurance-right';

export { insuranceGroupParam };

// Keeps one report bounded to about a quarter, enough for a monthly or quarterly summary.
export const maxReportDays = 92;
const dayMs = 24 * 60 * 60 * 1000;

export type ReportRange = { from: string; to: string; start: Date; end: Date };

// Defaults to the current Bangkok month up to today.
export function parseReportRange(params: URLSearchParams, now = new Date()): ReportRange | { error: string } {
  const today = bangkokDateString(now);
  const from = params.get('from') || `${today.slice(0, 8)}01`;
  const to = params.get('to') || today;
  const start = startOfBangkokDay(from);
  const toStart = startOfBangkokDay(to);
  if (!start || !toStart) return { error: 'วันที่ไม่ถูกต้อง' };
  if (start > toStart) return { error: 'วันที่เริ่มต้องไม่เกินวันที่สิ้นสุด' };
  const end = new Date(toStart.getTime() + dayMs);
  if (end.getTime() - start.getTime() > maxReportDays * dayMs) return { error: `เลือกช่วงวันที่ได้ไม่เกิน ${maxReportDays} วัน` };
  return { from, to, start, end };
}

export function dateRangeFilter(range: ReportRange) {
  return { gte: range.start, lt: range.end };
}

function inRange(range: ReportRange, value: Date | null): value is Date {
  return value !== null && value >= range.start && value < range.end;
}

function daysOf(range: ReportRange): string[] {
  const days: string[] = [];
  for (let time = range.start.getTime(); time < range.end.getTime(); time += dayMs) days.push(bangkokDateString(new Date(time)));
  return days;
}

function rate(delivered: number, failed: number): number | null {
  return delivered + failed === 0 ? null : Math.round((delivered / (delivered + failed)) * 100);
}

function tallyReasons(reasons: Array<string | null>) {
  const counts = new Map<string, number>();
  for (const reason of reasons) if (reason) counts.set(reason, (counts.get(reason) ?? 0) + 1);
  return [...counts].map(([reason, count]) => ({ reason, count })).sort((left, right) => right.count - left.count);
}

type Zone = { subdistrictCode: string; subdistrictName: string | null; displayName: string };

// The job's insurance right; jobs saved before rights were kept have none and count as "unknown".
type Insured = { insuranceGroup?: string | null; pttype?: string | null; pttypeName?: string | null };

export type PharmacyInput = {
  requests: Array<{ createdAt: Date; deliveryZone: Zone } & Insured>;
  attempts: Array<{ deliveredAt: Date | null; failedAt: Date | null; returnedAt: Date | null; failureReason: string | null; deliveryRequest: { deliveryZone: Zone } & Insured }>;
  backlog: Record<'prepared' | 'claimed' | 'in_transit' | 'return_required' | 'sync_review', number>;
};

type Counts = { confirmed: number; delivered: number; failed: number; returned: number };

function groupOf(job: Insured): InsuranceGroup {
  return insuranceGroupParam(job.insuranceGroup ?? null) ?? 'unknown';
}

// Confirmations and outcomes per insurance scheme (for the summary cards) and per HOSxP right (for the table).
// Always over every right, so the cards still show the other rights while the report is filtered to one.
export function summarizeInsurance(range: ReportRange, input: Pick<PharmacyInput, 'requests' | 'attempts'>) {
  const empty = (): Counts => ({ confirmed: 0, delivered: 0, failed: 0, returned: 0 });
  const groups = new Map<InsuranceGroup, Counts>();
  const rights = new Map<string, Counts & { pttype: string | null; name: string; group: InsuranceGroup }>();
  const count = (key: keyof Counts, job: Insured) => {
    const group = groupOf(job);
    const groupRow = groups.get(group) ?? empty();
    groups.set(group, groupRow);
    groupRow[key] += 1;
    const pttype = job.pttype ?? null;
    const rightKey = pttype ?? `group:${group}`;
    const rightRow = rights.get(rightKey) ?? { ...empty(), pttype, name: insuranceLabel({ code: pttype, name: job.pttypeName ?? null }), group };
    rights.set(rightKey, rightRow);
    rightRow[key] += 1;
  };
  for (const request of input.requests) if (inRange(range, request.createdAt)) count('confirmed', request);
  for (const attempt of input.attempts) {
    if (inRange(range, attempt.deliveredAt)) count('delivered', attempt.deliveryRequest);
    if (inRange(range, attempt.failedAt)) count('failed', attempt.deliveryRequest);
    if (inRange(range, attempt.returnedAt)) count('returned', attempt.deliveryRequest);
  }
  const confirmed = [...groups.values()].reduce((sum, row) => sum + row.confirmed, 0);
  const share = (value: number) => (confirmed === 0 ? null : Math.round((value / confirmed) * 100));
  return {
    byInsuranceGroup: insuranceGroups.filter((group) => groups.has(group)).map((group) => {
      const row = groups.get(group) as Counts;
      return { group, label: insuranceGroupLabels[group], ...row, share: share(row.confirmed), successRate: rate(row.delivered, row.failed) };
    }),
    byInsuranceRight: [...rights.values()]
      .sort((left, right) => insuranceGroups.indexOf(left.group) - insuranceGroups.indexOf(right.group) || right.confirmed - left.confirmed || left.name.localeCompare(right.name))
      .map((row) => ({ ...row, share: share(row.confirmed) })),
  };
}

// Pharmacy's view: how many patients were confirmed, how their medicine ended up, and where. With a right given,
// everything but the insurance summary counts only jobs of that right.
export function summarizePharmacy(range: ReportRange, all: PharmacyInput, right: InsuranceGroup | null = null) {
  const insurance = summarizeInsurance(range, all);
  const input = right === null ? all : {
    ...all,
    requests: all.requests.filter((request) => groupOf(request) === right),
    attempts: all.attempts.filter((attempt) => groupOf(attempt.deliveryRequest) === right),
  };
  const days = new Map(daysOf(range).map((date) => [date, { date, confirmed: 0, delivered: 0, failed: 0, returned: 0 }]));
  const subdistricts = new Map<string, { subdistrictCode: string; subdistrictName: string | null; confirmed: number; delivered: number; failed: number; returned: number }>();
  const subdistrict = (zone: Zone) => {
    const row = subdistricts.get(zone.subdistrictCode)
      ?? { subdistrictCode: zone.subdistrictCode, subdistrictName: zone.subdistrictName, confirmed: 0, delivered: 0, failed: 0, returned: 0 };
    subdistricts.set(zone.subdistrictCode, row);
    return row;
  };
  const totals = { confirmed: 0, delivered: 0, failed: 0, returned: 0 };
  const count = (key: 'confirmed' | 'delivered' | 'failed' | 'returned', at: Date, zone: Zone) => {
    totals[key] += 1;
    subdistrict(zone)[key] += 1;
    const day = days.get(bangkokDateString(at));
    if (day) day[key] += 1;
  };

  for (const request of input.requests) if (inRange(range, request.createdAt)) count('confirmed', request.createdAt, request.deliveryZone);
  const failedReasons: Array<string | null> = [];
  for (const attempt of input.attempts) {
    const zone = attempt.deliveryRequest.deliveryZone;
    if (inRange(range, attempt.deliveredAt)) count('delivered', attempt.deliveredAt, zone);
    if (inRange(range, attempt.failedAt)) {
      count('failed', attempt.failedAt, zone);
      failedReasons.push(attempt.failureReason);
    }
    if (inRange(range, attempt.returnedAt)) count('returned', attempt.returnedAt, zone);
  }

  return {
    totals: { ...totals, successRate: rate(totals.delivered, totals.failed) },
    bySubdistrict: [...subdistricts.values()].sort((left, right) => left.subdistrictCode.localeCompare(right.subdistrictCode)),
    byDay: [...days.values()],
    failureReasons: tallyReasons(failedReasons),
    backlog: input.backlog,
    right,
    ...insurance,
  };
}

type Rider = { id: string; displayName: string; avatarUpdatedAt?: Date | null; riderProfile: { riderCode: string; employmentCategory: string } | null };

export type DeliveryInput = Array<{
  claimedAt: Date | null; pickedUpAt: Date | null; deliveredAt: Date | null; failedAt: Date | null; failureReason: string | null;
  rider: Rider | null; deliveryRequest: { deliveryZone: Zone };
}>;

function average(values: number[]): number | null {
  return values.length === 0 ? null : Math.round(values.reduce((sum, value) => sum + value, 0) / values.length);
}

// The coordinator's view: each rider's and zone's results, and how long a delivery takes after pickup.
export function summarizeDeliveries(range: ReportRange, attempts: DeliveryInput) {
  const riders = new Map<string, { rider: Rider; claimed: number; delivered: number; failed: number; minutes: number[] }>();
  const zones = new Map<string, { zone: string; subdistrictCode: string; delivered: number; failed: number }>();
  const totals = { claimed: 0, delivered: 0, failed: 0 };
  const minutes: number[] = [];
  const failedReasons: Array<string | null> = [];

  for (const attempt of attempts) {
    const riderRow = attempt.rider && (riders.get(attempt.rider.id) ?? { rider: attempt.rider, claimed: 0, delivered: 0, failed: 0, minutes: [] });
    if (riderRow && attempt.rider) riders.set(attempt.rider.id, riderRow);
    const zone = attempt.deliveryRequest.deliveryZone;
    const zoneKey = `${zone.subdistrictCode}:${zone.displayName}`;
    const zoneRow = zones.get(zoneKey) ?? { zone: zone.displayName, subdistrictCode: zone.subdistrictCode, delivered: 0, failed: 0 };
    zones.set(zoneKey, zoneRow);

    if (inRange(range, attempt.claimedAt)) {
      totals.claimed += 1;
      if (riderRow) riderRow.claimed += 1;
    }
    if (inRange(range, attempt.deliveredAt)) {
      totals.delivered += 1;
      zoneRow.delivered += 1;
      if (riderRow) riderRow.delivered += 1;
      if (attempt.pickedUpAt) {
        const taken = (attempt.deliveredAt.getTime() - attempt.pickedUpAt.getTime()) / 60_000;
        minutes.push(taken);
        riderRow?.minutes.push(taken);
      }
    }
    if (inRange(range, attempt.failedAt)) {
      totals.failed += 1;
      zoneRow.failed += 1;
      if (riderRow) riderRow.failed += 1;
      failedReasons.push(attempt.failureReason);
    }
  }

  return {
    totals: { ...totals, successRate: rate(totals.delivered, totals.failed), averageMinutes: average(minutes) },
    byRider: [...riders.values()]
      .map((row) => ({
        riderId: row.rider.id,
        displayName: row.rider.displayName,
        avatarUpdatedAt: row.rider.avatarUpdatedAt ?? null,
        riderCode: row.rider.riderProfile?.riderCode ?? null,
        employmentCategory: row.rider.riderProfile?.employmentCategory ?? null,
        claimed: row.claimed,
        delivered: row.delivered,
        failed: row.failed,
        successRate: rate(row.delivered, row.failed),
        averageMinutes: average(row.minutes),
      }))
      .sort((left, right) => right.delivered - left.delivered || left.displayName.localeCompare(right.displayName, 'th')),
    byZone: [...zones.values()]
      .filter((row) => row.delivered + row.failed > 0)
      .map((row) => ({ ...row, successRate: rate(row.delivered, row.failed) }))
      .sort((left, right) => left.subdistrictCode.localeCompare(right.subdistrictCode) || left.zone.localeCompare(right.zone, 'th')),
    failureReasons: tallyReasons(failedReasons),
  };
}

export type FeeInput = Array<{ id: string; deliveredAt: Date | null; rider: Rider | null; deliveryRequest: { rateSatang: number | null; rateBackfilled?: boolean; deliveryZone: Zone } }>;

// Admin's payout view: one fee per delivered job, at the rate fixed when pharmacy confirmed the request;
// rateBackfilled marks a job priced afterwards from the rate table because none applied when it was confirmed.
export function summarizeFees(attempts: FeeInput) {
  const riders = new Map<string, { rider: Rider; deliveries: number; totalSatang: number; unpriced: number }>();
  const totals = { deliveries: 0, totalSatang: 0, unpriced: 0, backfilled: 0 };
  const delivered = attempts
    .filter((attempt): attempt is FeeInput[number] & { deliveredAt: Date; rider: Rider } => attempt.deliveredAt !== null && attempt.rider !== null)
    .sort((left, right) => left.deliveredAt.getTime() - right.deliveredAt.getTime());

  for (const attempt of delivered) {
    const row = riders.get(attempt.rider.id) ?? { rider: attempt.rider, deliveries: 0, totalSatang: 0, unpriced: 0 };
    riders.set(attempt.rider.id, row);
    const fee = attempt.deliveryRequest.rateSatang;
    row.deliveries += 1;
    totals.deliveries += 1;
    if (fee === null) {
      row.unpriced += 1;
      totals.unpriced += 1;
    } else {
      row.totalSatang += fee;
      totals.totalSatang += fee;
      if (attempt.deliveryRequest.rateBackfilled) totals.backfilled += 1;
    }
  }

  return {
    totals,
    byRider: [...riders.values()]
      .map((row) => ({
        riderId: row.rider.id,
        displayName: row.rider.displayName,
        avatarUpdatedAt: row.rider.avatarUpdatedAt ?? null,
        riderCode: row.rider.riderProfile?.riderCode ?? null,
        employmentCategory: row.rider.riderProfile?.employmentCategory ?? null,
        deliveries: row.deliveries,
        totalSatang: row.totalSatang,
        unpriced: row.unpriced,
      }))
      .sort((left, right) => (left.riderCode ?? '').localeCompare(right.riderCode ?? '') || left.displayName.localeCompare(right.displayName, 'th')),
    lines: delivered.map((attempt) => ({
      date: bangkokDateString(attempt.deliveredAt),
      riderCode: attempt.rider.riderProfile?.riderCode ?? null,
      displayName: attempt.rider.displayName,
      packageCode: shortCode(attempt.id),
      subdistrictCode: attempt.deliveryRequest.deliveryZone.subdistrictCode,
      zone: attempt.deliveryRequest.deliveryZone.displayName,
      rateSatang: attempt.deliveryRequest.rateSatang,
      rateBackfilled: attempt.deliveryRequest.rateBackfilled === true,
    })),
  };
}

// Text that a spreadsheet would read as a formula (=, +, -, @, tab, CR) gets a leading apostrophe,
// because names such as a rider's display name are typed by users. Numbers are written as they are.
function csvCell(value: string | number | null): string {
  if (value === null) return '';
  const text = typeof value === 'string' && /^[=+\-@\t\r]/.test(value) ? `'${value}` : String(value);
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

// A byte-order mark makes Excel read the Thai text as UTF-8.
export function toCsv(headers: string[], rows: Array<Array<string | number | null>>): string {
  return `﻿${[headers, ...rows].map((row) => row.map(csvCell).join(',')).join('\r\n')}\r\n`;
}

export function csvResponse(name: string, range: ReportRange, body: string): Response {
  return new Response(body, {
    headers: {
      'content-type': 'text/csv; charset=utf-8',
      'content-disposition': `attachment; filename="${name}-${range.from}-${range.to}.csv"`,
      'cache-control': 'no-store',
    },
  });
}

const thaiMonthNames = ['มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน', 'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม'];
const thaiShortMonthNames = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];

function thaiDay(date: string): string {
  const [year, month, day] = date.split('-').map(Number);
  return `${day} ${thaiShortMonthNames[month - 1]} ${year + 543}`;
}

// "ประจำเดือน ตุลาคม 2569" when the range is one whole calendar month, otherwise the two dates.
export function reportPeriodLabel(from: string, to: string): string {
  const [year, month] = from.split('-').map(Number);
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  if (from.endsWith('-01') && to === `${from.slice(0, 8)}${String(lastDay).padStart(2, '0')}`) return `ประจำเดือน ${thaiMonthNames[month - 1]} ${year + 543}`;
  return from === to ? `ประจำวันที่ ${thaiDay(from)}` : `ระหว่างวันที่ ${thaiDay(from)} ถึง ${thaiDay(to)}`;
}

// "02/10/2569 09:47:19" in Bangkok time, the order date as the billing sheet prints it.
export function thaiDateTime(value: Date): string {
  const local = new Date(value.getTime() + 7 * 60 * 60 * 1000).toISOString();
  return `${local.slice(8, 10)}/${local.slice(5, 7)}/${Number(local.slice(0, 4)) + 543} ${local.slice(11, 19)}`;
}

type HealthCenterRef = { name: string; hospcode: string | null } | null;

export type DistrictInput = Array<{
  id: string; deliveredAt: Date | null; rider: Rider | null;
  deliveryRequest: Insured & {
    createdAt: Date; hn: string; patientName: string; hosVisitNumber: string | null; rateSatang: number | null;
    deliveryZone: Zone & { healthCenter?: HealthCenterRef };
  };
}>;

export const noHealthCenterName = 'ไม่ระบุ รพ.สต.';

// The district overview handed to the finance office: delivered jobs per health centre (รพ.สต.) with the billed
// price, then every job as a line. A zone with no health centre set is listed last as "ไม่ระบุ รพ.สต.".
export function summarizeDistrict(attempts: DistrictInput) {
  const delivered = attempts
    .filter((attempt): attempt is DistrictInput[number] & { deliveredAt: Date } => attempt.deliveredAt !== null)
    .sort((left, right) => left.deliveryRequest.createdAt.getTime() - right.deliveryRequest.createdAt.getTime() || left.deliveredAt.getTime() - right.deliveredAt.getTime());
  type Line = ReturnType<typeof lineOf>;
  const lineOf = (attempt: (typeof delivered)[number]) => ({
    patientName: attempt.deliveryRequest.patientName,
    orderedDate: thaiDateTime(attempt.deliveryRequest.createdAt).slice(0, 10),
    orderedTime: thaiDateTime(attempt.deliveryRequest.createdAt).slice(11),
    deliveredAt: thaiDateTime(attempt.deliveredAt),
    deliveryCode: shortCode(attempt.id),
    visitNumber: attempt.deliveryRequest.hosVisitNumber,
    hn: attempt.deliveryRequest.hn,
    rider: attempt.rider?.displayName ?? null,
    rateSatang: attempt.deliveryRequest.rateSatang,
    insurance: insuranceLabel({ code: attempt.deliveryRequest.pttype ?? null, name: attempt.deliveryRequest.pttypeName ?? null }),
    insuranceGroup: groupOf(attempt.deliveryRequest),
    subdistrict: attempt.deliveryRequest.deliveryZone.subdistrictName ?? attempt.deliveryRequest.deliveryZone.subdistrictCode,
  });
  type Centre = { name: string; hospcode: string | null; deliveries: number; totalSatang: number; unpriced: number; byGroup: Partial<Record<InsuranceGroup, number>>; lines: Line[] };
  const centres = new Map<string, Centre>();
  const totals = { deliveries: 0, totalSatang: 0, unpriced: 0, byGroup: {} as Partial<Record<InsuranceGroup, number>> };

  for (const attempt of delivered) {
    const centre = attempt.deliveryRequest.deliveryZone.healthCenter ?? null;
    const key = centre?.name ?? '';
    const row = centres.get(key) ?? { name: centre?.name ?? noHealthCenterName, hospcode: centre?.hospcode ?? null, deliveries: 0, totalSatang: 0, unpriced: 0, byGroup: {}, lines: [] };
    centres.set(key, row);
    const line = lineOf(attempt);
    row.lines.push(line);
    row.deliveries += 1;
    totals.deliveries += 1;
    row.byGroup[line.insuranceGroup] = (row.byGroup[line.insuranceGroup] ?? 0) + 1;
    totals.byGroup[line.insuranceGroup] = (totals.byGroup[line.insuranceGroup] ?? 0) + 1;
    if (line.rateSatang === null) {
      row.unpriced += 1;
      totals.unpriced += 1;
    } else {
      row.totalSatang += line.rateSatang;
      totals.totalSatang += line.rateSatang;
    }
  }

  return {
    totals,
    // The schemes that appear, in the usual order, so the summary shows one count column for each.
    groups: insuranceGroups.filter((group) => totals.byGroup[group]).map((group) => ({ group, label: insuranceGroupLabels[group] })),
    byHealthCenter: [...centres.entries()]
      .sort(([left], [right]) => (left === '' ? 1 : 0) - (right === '' ? 1 : 0) || left.localeCompare(right, 'th'))
      .map(([, row]) => row),
  };
}
