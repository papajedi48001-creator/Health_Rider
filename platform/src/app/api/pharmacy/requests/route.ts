import { NextRequest, NextResponse } from 'next/server';
import { getSessionFromRequest } from '@/auth/current-session';
import { requireRole } from '@/auth/require-role';
import { backfillInsuranceRights } from '@/domain/delivery/backfill-insurance-right';
import { refreshJobsFromHos } from '@/domain/delivery/refresh-from-hos';
import { insuranceGroupParam } from '@/domain/delivery/insurance-right';
import { getHosCandidateRepository } from '@/hos/mysql-candidate-repository';
import { hosVillageHealthCenters, zoneHealthCenterName } from '@/hos/village-health-centers';
import { db } from '@/lib/db';
import { handleRoute } from '@/lib/route';

export const dynamic = 'force-dynamic';

// The label prints the รพ.สต. by name, so the zone carries the name rather than the related record.
function zoneWithHealthCenter<T extends { subdistrictCode: string; villageCode: string; healthCenter: { name: string } | null }>(zone: T, fromHos: Map<string, string>) {
  const { healthCenter: _chosen, ...rest } = zone;
  return { ...rest, healthCenterName: zoneHealthCenterName(zone, fromHos) };
}

const recentDays = 14;

// Requests pharmacy still acts on: no package yet, a package waiting for a rider, or medication to take back.
export async function GET(request: NextRequest) {
  return handleRoute(async () => {
    const user = requireRole(await getSessionFromRequest(request), 'pharmacy', 'admin');
    // Jobs confirmed before rights were kept get theirs from HOSxP; HOSxP being down never blocks the board.
    await backfillInsuranceRights(getHosCandidateRepository, db);
    const requests = await db.deliveryRequest.findMany({
      where: { cancelledAt: null, createdAt: { gte: new Date(Date.now() - recentDays * 24 * 60 * 60 * 1000) } },
      orderBy: { createdAt: 'asc' },
      select: {
        id: true, hosVisitNumber: true, hn: true, patientName: true, telephone: true, deliveryAddress: true, deliveryVersion: true, createdAt: true,
        insuranceGroup: true, pttype: true, pttypeName: true,
        deliveryZone: { select: { id: true, displayName: true, subdistrictCode: true, subdistrictName: true, villageCode: true, healthCenter: { select: { name: true } } } },
        attempts: { orderBy: { createdAt: 'desc' }, select: { id: true, status: true, failureReason: true, failedAt: true, riderId: true } },
      },
    });

    // Labels print from these, so jobs saved without name titles or village names get them before the board shows; HOSxP being down never blocks it.
    const [refreshed, healthCenters] = await Promise.all([refreshJobsFromHos(getHosCandidateRepository, db), hosVillageHealthCenters()]);
    const rows = requests.map((item) => ({
      id: item.id, visitNumber: item.hosVisitNumber, hn: item.hn, patientName: refreshed.get(item.id)?.patientName ?? item.patientName, deliveryAddress: refreshed.get(item.id)?.deliveryAddress ?? item.deliveryAddress,
      telephone: item.telephone, deliveryVersion: item.deliveryVersion,
      insurance: { group: insuranceGroupParam(item.insuranceGroup) ?? 'unknown', code: item.pttype, name: item.pttypeName }, zone: zoneWithHealthCenter(item.deliveryZone, healthCenters), createdAt: item.createdAt, latestAttempt: item.attempts[0] ? { id: item.attempts[0].id, status: item.attempts[0].status, failureReason: item.attempts[0].failureReason, failedAt: item.attempts[0].failedAt } : null,
      // A job no rider has ever had can be deleted; one with delivery history keeps it.
      deletable: item.attempts.every((attempt) => attempt.status === 'prepared' && attempt.riderId === null),
    }));
    return NextResponse.json({
      toPrepare: rows.filter((row) => !row.latestAttempt || row.latestAttempt.status === 'returned'),
      awaitingRider: rows.filter((row) => row.latestAttempt?.status === 'prepared'),
      returnRequired: rows.filter((row) => row.latestAttempt?.status === 'return_required'),
      // Zones are an admin menu; others are told to ask an admin.
      canManageZones: user.role === 'admin',
    });
  });
}
