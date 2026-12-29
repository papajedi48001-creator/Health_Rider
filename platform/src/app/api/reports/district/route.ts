import { NextRequest, NextResponse } from 'next/server';
import { getSessionFromRequest } from '@/auth/current-session';
import { requireRole } from '@/auth/require-role';
import { backfillInsuranceRights } from '@/domain/delivery/backfill-insurance-right';
import { calendarDate, rateForUnpricedJob } from '@/domain/delivery/service-rate';
import { insuranceGroupLabels } from '@/domain/delivery/insurance-right';
import { csvResponse, dateRangeFilter, parseReportRange, reportPeriodLabel, summarizeDistrict, toCsv } from '@/domain/reports/reports';
import { getHosCandidateRepository } from '@/hos/mysql-candidate-repository';
import { hosVillageHealthCenters, zoneHealthCenterName } from '@/hos/village-health-centers';
import { db } from '@/lib/db';
import { bangkokDateString } from '@/lib/time';
import { handleRoute, invalidInput } from '@/lib/route';

export const dynamic = 'force-dynamic';

const baht = (satang: number | null) => (satang === null ? null : (satang / 100).toFixed(2));

// The district overview: delivered jobs per health centre (รพ.สต.) with the billed price, then every job.
export async function GET(request: NextRequest) {
  return handleRoute(async () => {
    requireRole(await getSessionFromRequest(request), 'pharmacy', 'admin');
    const range = parseReportRange(request.nextUrl.searchParams);
    if ('error' in range) return invalidInput(range.error);

    // Jobs confirmed before rights were kept get theirs from HOSxP first; HOSxP being down never blocks the report.
    await backfillInsuranceRights(getHosCandidateRepository, db);

    const [attempts, rates, fromHos, centres] = await Promise.all([
      db.deliveryAttempt.findMany({
        where: { deliveredAt: dateRangeFilter(range) },
        select: {
          id: true, deliveredAt: true,
          rider: { select: { id: true, displayName: true, riderProfile: { select: { riderCode: true, employmentCategory: true } } } },
          deliveryRequest: {
            select: {
              createdAt: true, hn: true, patientName: true, hosVisitNumber: true, rateSatang: true, insuranceGroup: true, pttype: true, pttypeName: true,
              deliveryZone: { select: { id: true, subdistrictCode: true, subdistrictName: true, villageCode: true, displayName: true, healthCenter: { select: { name: true, hospcode: true } } } },
            },
          },
        },
      }),
      db.serviceRate.findMany({ select: { subdistrictCode: true, deliveryZoneId: true, rateSatang: true, effectiveFrom: true, createdAt: true } }),
      hosVillageHealthCenters(),
      db.healthCenter.findMany({ select: { name: true, hospcode: true } }),
    ]);
    // The รพ.สต. of each job as the parcel label prints it: admin's choice for the zone, else the one HOSxP maps the village to.
    // Its hospcode comes from the รพ.สต. list in settings when the name matches.
    const hospcodes = new Map(centres.map((centre) => [centre.name, centre.hospcode]));
    const withCentre = attempts.map((attempt) => {
      const zone = attempt.deliveryRequest.deliveryZone;
      const name = zoneHealthCenterName(zone, fromHos);
      const healthCenter = name ? { name, hospcode: zone.healthCenter?.hospcode ?? hospcodes.get(name) ?? null } : null;
      return { ...attempt, deliveryRequest: { ...attempt.deliveryRequest, deliveryZone: { ...zone, healthCenter } } };
    });
    // Jobs confirmed before their zone or subdistrict had a price are billed at the rate set for them later, as on the fee report.
    const priced = withCentre.map((attempt) => {
      if (attempt.deliveryRequest.rateSatang !== null) return attempt;
      const rate = rateForUnpricedJob(rates, attempt.deliveryRequest.deliveryZone, calendarDate(bangkokDateString(attempt.deliveryRequest.createdAt)));
      return rate ? { ...attempt, deliveryRequest: { ...attempt.deliveryRequest, rateSatang: rate.rateSatang } } : attempt;
    });
    const summary = summarizeDistrict(priced);
    const period = reportPeriodLabel(range.from, range.to);

    if (request.nextUrl.searchParams.get('format') === 'csv') {
      return csvResponse('district-report', range, toCsv(
        [`รายงานการจัดส่งภาพรวมอำเภอ ${period}`],
        [
          ['ลำดับ', 'รพ.สต.', 'รหัสสถานบริการ', 'จำนวนงานส่งสำเร็จ', ...summary.groups.map((group) => group.label), 'ราคาวางบิลรวม (บาท)', 'งานที่ยังไม่มีราคา'],
          ...summary.byHealthCenter.map((row, index) => [index + 1, row.name, row.hospcode, row.deliveries, ...summary.groups.map((group) => row.byGroup[group.group] ?? 0), baht(row.totalSatang), row.unpriced]),
          ['', 'รวม', '', summary.totals.deliveries, ...summary.groups.map((group) => summary.totals.byGroup[group.group] ?? 0), baht(summary.totals.totalSatang), summary.totals.unpriced],
          [],
          ['รพ.สต.', 'ลำดับ', 'ชื่อผู้ใช้บริการ', 'วันที่สร้างออเดอร์', 'เวลาสร้างออเดอร์', 'เลขที่การจัดส่ง', 'เลขออเดอร์ (VN)', 'HN', 'บริการขนส่ง', 'ราคาวางบิล (บาท)', 'ประเภทสิทธิ', 'กลุ่มสิทธิ', 'วันที่ส่งสำเร็จ'],
          ...summary.byHealthCenter.flatMap((row) => row.lines.map((line, index) => [
            row.name, index + 1, line.patientName, line.orderedDate, line.orderedTime, line.deliveryCode, line.visitNumber, line.hn, line.rider, baht(line.rateSatang), line.insurance, insuranceGroupLabels[line.insuranceGroup], line.deliveredAt,
          ])),
        ],
      ));
    }
    return NextResponse.json({ from: range.from, to: range.to, period, ...summary }, { headers: { 'cache-control': 'no-store' } });
  });
}
