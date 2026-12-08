import { NextRequest, NextResponse } from 'next/server';
import { getSessionFromRequest } from '@/auth/current-session';
import { requireRole } from '@/auth/require-role';
import { parseBrandInput, themePresets } from '@/brand/brand';
import { brandSettingKey, readBrand, savedBrandValue, writeBrandValue } from '@/brand/brand-store';
import { audit } from '@/domain/audit/write-audit-event';
import { DomainError } from '@/domain/errors';
import { db } from '@/lib/db';
import { readJsonBody } from '@/lib/http';
import { handleRoute } from '@/lib/route';

export const dynamic = 'force-dynamic';

// Settings > Brand: the program, hospital and mascot names and the colour theme.
export async function GET(request: NextRequest) {
  return handleRoute(async () => {
    requireRole(await getSessionFromRequest(request), 'admin');
    return NextResponse.json({ brand: await readBrand(), presets: themePresets });
  });
}

export async function PUT(request: NextRequest) {
  return handleRoute(async () => {
    const admin = requireRole(await getSessionFromRequest(request), 'admin');
    const parsed = parseBrandInput(await readJsonBody(request));
    if ('error' in parsed) throw new DomainError(parsed.error);
    const before = await readBrand();
    await db.$transaction(async (tx) => {
      const saved = await savedBrandValue(tx);
      await writeBrandValue(tx, { ...saved, ...parsed.input }, admin.id);
      const { mascot: _mascot, ...oldValues } = before;
      await audit(tx, { actorId: admin.id, action: 'system_setting.updated', auditableType: 'SystemSetting', auditableId: brandSettingKey, oldValues, newValues: parsed.input });
    });
    return NextResponse.json({ brand: await readBrand() });
  });
}

// Back to the original names and theme; an uploaded mascot stays until it is removed on its own.
export async function DELETE(request: NextRequest) {
  return handleRoute(async () => {
    const admin = requireRole(await getSessionFromRequest(request), 'admin');
    await db.$transaction(async (tx) => {
      const { mascot } = await savedBrandValue(tx);
      await writeBrandValue(tx, mascot ? { mascot } : {}, admin.id);
      await audit(tx, { actorId: admin.id, action: 'system_setting.reset', auditableType: 'SystemSetting', auditableId: brandSettingKey });
    });
    return NextResponse.json({ brand: await readBrand() });
  });
}
