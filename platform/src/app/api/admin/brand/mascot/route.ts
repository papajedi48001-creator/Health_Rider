import { NextRequest, NextResponse } from 'next/server';
import { getSessionFromRequest } from '@/auth/current-session';
import { requireRole } from '@/auth/require-role';
import { brandSettingKey, readBrand, savedBrandValue, writeBrandValue } from '@/brand/brand-store';
import { decodeMascot, removeMascots, saveMascot } from '@/brand/mascot-storage';
import { audit } from '@/domain/audit/write-audit-event';
import { DomainError } from '@/domain/errors';
import { db } from '@/lib/db';
import { readJsonBody } from '@/lib/http';
import { handleRoute } from '@/lib/route';

export const dynamic = 'force-dynamic';

// Uploads the installation's own mascot: a full-body picture, and optionally a face for the small round spots.
// A new full picture without a face drops an older face, so the two never come from different mascots.
export async function PUT(request: NextRequest) {
  return handleRoute(async () => {
    const admin = requireRole(await getSessionFromRequest(request), 'admin');
    const body = (await readJsonBody(request)) as { full?: unknown; face?: unknown } | undefined;
    if (body?.full === undefined) throw new DomainError('ต้องเลือกรูปมาสคอตแบบเต็มตัว');
    const full = decodeMascot(body.full);
    const face = body.face === undefined || body.face === null ? null : decodeMascot(body.face);
    await saveMascot('full', full);
    if (face) await saveMascot('face', face);
    const version = Date.now();
    await db.$transaction(async (tx) => {
      const saved = await savedBrandValue(tx);
      await writeBrandValue(tx, { ...saved, mascot: { full: version, face: face ? version : null } }, admin.id);
      await audit(tx, { actorId: admin.id, action: 'system_setting.updated', auditableType: 'SystemSetting', auditableId: brandSettingKey, newValues: { mascotUploaded: true, withFace: Boolean(face) } });
    });
    return NextResponse.json({ brand: await readBrand() });
  });
}

// Back to the original mascot drawing.
export async function DELETE(request: NextRequest) {
  return handleRoute(async () => {
    const admin = requireRole(await getSessionFromRequest(request), 'admin');
    await db.$transaction(async (tx) => {
      const { mascot: _mascot, ...rest } = await savedBrandValue(tx);
      await writeBrandValue(tx, rest, admin.id);
      await audit(tx, { actorId: admin.id, action: 'system_setting.updated', auditableType: 'SystemSetting', auditableId: brandSettingKey, newValues: { mascotRemoved: true } });
    });
    await removeMascots();
    return NextResponse.json({ brand: await readBrand() });
  });
}
