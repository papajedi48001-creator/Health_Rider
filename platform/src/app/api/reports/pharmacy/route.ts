import { NextRequest, NextResponse } from 'next/server';
import { getSessionFromRequest } from '@/auth/current-session';
import { requireRole } from '@/auth/require-role';
import { backfillInsuranceRights } from '@/domain/delivery/backfill-insurance-right';
import { insuranceGroupLabels } from '@/domain/delivery/insurance-right';
import { csvResponse, dateRangeFilter, insuranceGroupParam, parseReportRange, summarizePharmacy, toCsv } from '@/domain/reports/reports';
import { getHosCandidateRepository } from '@/hos/mysql-candidate-repository';
import { db } from '@/lib/db';
import { failureReasonLabels } from '@/lib/labels';
import { handleRoute, invalidInput } from '@/lib/route';

export const dynamic = 'force-dynamic';

const zone = { select: { subdistrictCode: true, subdistrictName: true, displayName: true } } as const;
const insured = { insuranceGroup: true, pttype: true, pttypeName: true } as const;
const backlogStatuses = ['prepared', 'claimed', 'in_transit', 'return_required', 'sync_review'] as const;

// Pharmacy's report: confirmations from HOSxP, outcomes and returns by subdistrict and day, and today's open work.
export async function GET(request: NextRequest) {
  return handleRoute(async () => {
    requireRole(await getSessionFromRequest(request), 'pharmacy', 'admin');
    const range = parseReportRange(request.nextUrl.searchParams);
    if ('error' in range) return invalidInput(range.error);
    const within = dateRangeFilter(range);
    const rightParam = request.nextUrl.searchParams.get('right');
    const right = insuranceGroupParam(rightParam);
    if (rightParam && !right) return invalidInput('สิทธิการรักษาไม่ถูกต้อง');

    // Jobs confirmed before rights were kept get theirs from HOSxP first; HOSxP being down never blocks the report.
    await backfillInsuranceRights(getHosCandidateRepository, db);

    const [requests, attempts, open] = await Promise.all([
      db.deliveryRequest.findMany({ where: { createdAt: within }, select: { createdAt: true, deliveryZone: zone, ...insured } }),
      db.deliveryAttempt.findMany({
        where: { OR: [{ deliveredAt: within }, { failedAt: within }, { returnedAt: within }] },
        select: { deliveredAt: true, failedAt: true, returnedAt: true, failureReason: true, deliveryRequest: { select: { deliveryZone: zone, ...insured } } },
      }),
      db.deliveryAttempt.groupBy({ by: ['status'], where: { status: { in: [...backlogStatuses] }, ...(right ? { deliveryRequest: { insuranceGroup: right } } : {}) }, _count: { _all: true } }),
    ]);
    const backlog = Object.fromEntries(backlogStatuses.map((status) => [status, open.find((row) => row.status === status)?._count._all ?? 0])) as Record<(typeof backlogStatuses)[number], number>;
    const summary = summarizePharmacy(range, { requests, attempts, backlog }, right);

    if (request.nextUrl.searchParams.get('format') === 'csv') {
      return csvResponse(right ? `pharmacy-report-${right}` : 'pharmacy-report', range, toCsv(
        [right ? `สิทธิ: ${insuranceGroupLabels[right]}` : 'ทุกสิทธิ'],
        [
          ['วันที่', 'ยืนยันจาก HOSxP', 'ส่งสำเร็จ', 'ส่งไม่สำเร็จ', 'รับยาคืน'],
          ...summary.byDay.map((day) => [day.date, day.confirmed, day.delivered, day.failed, day.returned]),
          ['รวม', summary.totals.confirmed, summary.totals.delivered, summary.totals.failed, summary.totals.returned],
          [],
          ['ตำบล', 'ยืนยันจาก HOSxP', 'ส่งสำเร็จ', 'ส่งไม่สำเร็จ', 'รับยาคืน'],
          ...summary.bySubdistrict.map((row) => [row.subdistrictName ?? row.subdistrictCode, row.confirmed, row.delivered, row.failed, row.returned]),
          [],
          ['สาเหตุที่ส่งไม่สำเร็จ', 'จำนวน'],
          ...summary.failureReasons.map((row) => [failureReasonLabels[row.reason as keyof typeof failureReasonLabels] ?? row.reason, row.count]),
          [],
          ['กลุ่มสิทธิ (ทุกสิทธิ)', 'ยืนยันจาก HOSxP', 'ส่งสำเร็จ', 'ส่งไม่สำเร็จ', 'รับยาคืน', 'สัดส่วน (%)', 'อัตราสำเร็จ (%)'],
          ...summary.byInsuranceGroup.map((row) => [row.label, row.confirmed, row.delivered, row.failed, row.returned, row.share, row.successRate]),
          [],
          ['รหัสสิทธิ', 'ชื่อสิทธิ', 'กลุ่มสิทธิ', 'ยืนยันจาก HOSxP', 'ส่งสำเร็จ', 'ส่งไม่สำเร็จ', 'รับยาคืน', 'สัดส่วน (%)'],
          ...summary.byInsuranceRight.map((row) => [row.pttype, row.name, insuranceGroupLabels[row.group], row.confirmed, row.delivered, row.failed, row.returned, row.share]),
        ],
      ));
    }
    return NextResponse.json({ from: range.from, to: range.to, ...summary }, { headers: { 'cache-control': 'no-store' } });
  });
}
