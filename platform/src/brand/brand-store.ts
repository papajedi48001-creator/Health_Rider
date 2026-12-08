import type { Prisma } from '@prisma/client';
import { cache } from 'react';
import { db } from '@/lib/db';
import { currentLicenseState } from '@/license/license-store';
import { defaultBrand, normalizeBrand, type BrandSettings } from '@/brand/brand';

export const brandSettingKey = 'brand';

// The saved brand, read once per request. The hospital name falls back to the licensee on the installed key,
// then to the original hospital. A database that cannot be reached gives the defaults, so a page still renders.
export async function readBrand(): Promise<BrandSettings> {
  try {
    const [row, license] = await Promise.all([
      db.systemSetting.findUnique({ where: { key: brandSettingKey } }),
      currentLicenseState().catch(() => null),
    ]);
    const licensee = license?.license?.licensee.name;
    return normalizeBrand(row?.value, licensee ? { ...defaultBrand, hospitalName: licensee } : defaultBrand);
  } catch {
    return defaultBrand;
  }
}

export const currentBrand = cache(readBrand);

type Tx = Parameters<Parameters<typeof db.$transaction>[0]>[0];

export async function savedBrandValue(tx: Tx = db): Promise<Record<string, unknown>> {
  const row = await tx.systemSetting.findUnique({ where: { key: brandSettingKey } });
  return (row?.value && typeof row.value === 'object' ? row.value : {}) as Record<string, unknown>;
}

export async function writeBrandValue(tx: Tx, value: Record<string, unknown>, updatedById: string): Promise<void> {
  const json = value as Prisma.InputJsonObject;
  await tx.systemSetting.upsert({ where: { key: brandSettingKey }, create: { key: brandSettingKey, value: json, updatedById }, update: { value: json, updatedById } });
}
