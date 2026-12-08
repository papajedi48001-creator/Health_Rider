import { NextRequest, NextResponse } from 'next/server';
import { getSessionFromRequest } from '@/auth/current-session';
import { requireRole } from '@/auth/require-role';
import { audit } from '@/domain/audit/write-audit-event';
import { DomainError } from '@/domain/errors';
import { downloadCodeHash, downloadCodeKey, installerFile, saveDownloadCode, validDownloadCode } from '@/download/installer';
import { db } from '@/lib/db';
import { isLicensedEdition } from '@/lib/edition';
import { readJsonBody } from '@/lib/http';
import { handleRoute } from '@/lib/route';

export const dynamic = 'force-dynamic';

// The licensed edition does not hand out the installer.
function requireVendorEdition() {
  if (isLicensedEdition()) throw new DomainError('ฉบับ license ไม่มีการแจกตัวติดตั้ง', 404);
}

async function view() {
  const file = await installerFile();
  return { codeSet: !!(await downloadCodeHash()), file: file ? { name: file.name, size: file.size } : null };
}

// Settings > Download: the code hospitals type on /download to get the installer.
export async function GET(request: NextRequest) {
  return handleRoute(async () => {
    requireVendorEdition();
    requireRole(await getSessionFromRequest(request), 'admin');
    return NextResponse.json(await view());
  });
}

export async function PUT(request: NextRequest) {
  return handleRoute(async () => {
    requireVendorEdition();
    const admin = requireRole(await getSessionFromRequest(request), 'admin');
    const body = await readJsonBody(request) as { code?: unknown } | undefined;
    const code = validDownloadCode(body?.code);
    if (!code) throw new DomainError('รหัสดาวน์โหลดต้องยาว 6 ถึง 100 ตัวอักษร');
    await db.$transaction(async (tx) => {
      await saveDownloadCode(tx, code, admin.id);
      // The code itself is never written to the audit log.
      await audit(tx, { actorId: admin.id, action: 'system_setting.updated', auditableType: 'SystemSetting', auditableId: downloadCodeKey, newValues: { codeSet: true } });
    });
    return NextResponse.json(await view());
  });
}

// Turns downloads off until a new code is set.
export async function DELETE(request: NextRequest) {
  return handleRoute(async () => {
    requireVendorEdition();
    const admin = requireRole(await getSessionFromRequest(request), 'admin');
    await db.$transaction(async (tx) => {
      await tx.systemSetting.deleteMany({ where: { key: downloadCodeKey } });
      await audit(tx, { actorId: admin.id, action: 'system_setting.updated', auditableType: 'SystemSetting', auditableId: downloadCodeKey, newValues: { codeSet: false } });
    });
    return NextResponse.json(await view());
  });
}
