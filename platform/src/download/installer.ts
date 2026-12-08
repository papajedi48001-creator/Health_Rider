import { stat, readdir } from 'node:fs/promises';
import path from 'node:path';
import bcrypt from 'bcryptjs';
import type { Prisma } from '@prisma/client';
import { db } from '@/lib/db';

// The installer zip this server hands out: made from this version's own source in the Docker build
// (scripts/make-installer-zip.mjs), so the download always matches the running version.
export function installerFolder(environment: Record<string, string | undefined> = process.env): string {
  return environment.INSTALLER_PATH?.trim() || path.join(process.cwd(), 'installer');
}

export type InstallerFile = { name: string; path: string; size: number };

export async function installerFile(folder = installerFolder()): Promise<InstallerFile | null> {
  try {
    const name = (await readdir(folder)).filter((file) => /^health-rider-v\d+\.\d+\.\d+\.zip$/.test(file)).sort().at(-1);
    if (!name) return null;
    const file = path.join(folder, name);
    return { name, path: file, size: (await stat(file)).size };
  } catch {
    return null;
  }
}

// The install guide, copied next to the server in the Docker image.
export function installGuidePath(): string {
  return path.join(process.cwd(), 'install', 'README.md');
}

// The vendor gives this code to each hospital it sells to; only its bcrypt hash is stored.
export const downloadCodeKey = 'download.code';
const minimumLength = 6;

export async function downloadCodeHash(): Promise<string | null> {
  const row = await db.systemSetting.findUnique({ where: { key: downloadCodeKey } });
  const value = row?.value as { hash?: unknown } | null | undefined;
  return typeof value?.hash === 'string' ? value.hash : null;
}

export async function checkDownloadCode(code: string): Promise<boolean> {
  const hash = await downloadCodeHash();
  return !!hash && !!code && (await bcrypt.compare(code, hash));
}

export function validDownloadCode(code: unknown): string | null {
  if (typeof code !== 'string') return null;
  const trimmed = code.trim();
  return trimmed.length >= minimumLength && trimmed.length <= 100 ? trimmed : null;
}

export async function saveDownloadCode(tx: Prisma.TransactionClient, code: string, updatedById: string): Promise<void> {
  const value = { hash: await bcrypt.hash(code, 10), setAt: new Date().toISOString() };
  await tx.systemSetting.upsert({ where: { key: downloadCodeKey }, create: { key: downloadCodeKey, value, updatedById }, update: { value, updatedById } });
}
