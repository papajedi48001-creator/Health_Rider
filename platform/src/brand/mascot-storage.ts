import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { DomainError } from '@/domain/errors';

export const maximumMascotBytes = 1536 * 1024;
export const mascotKinds = ['full', 'face'] as const;
export type MascotKind = (typeof mascotKinds)[number];

export function isMascotKind(value: unknown): value is MascotKind {
  return mascotKinds.includes(value as MascotKind);
}

// An uploaded mascot sits beside the delivery evidence, in a "brand" folder that no attempt id can name.
function mascotFile(kind: MascotKind): string {
  const root = process.env.EVIDENCE_STORAGE_PATH?.trim();
  if (!root) throw new Error('EVIDENCE_STORAGE_PATH is required to store the mascot');
  return path.join(path.resolve(root), 'brand', `mascot-${kind}.png`);
}

const pngSignature = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

/** Accepts a base64 PNG the browser already shrank (a transparent background keeps the mascot cut out). */
export function decodeMascot(base64Png: unknown): Buffer {
  if (typeof base64Png !== 'string') throw new DomainError('ต้องเลือกรูปมาสคอต');
  const data = Buffer.from(base64Png.replace(/^data:image\/png;base64,/, ''), 'base64');
  if (data.length === 0 || data.length > maximumMascotBytes) throw new DomainError('รูปมาสคอตต้องมีขนาดไม่เกิน 1.5 MB');
  if (!pngSignature.every((byte, index) => data[index] === byte)) throw new DomainError('รูปมาสคอตต้องเป็นไฟล์ PNG');
  return data;
}

export async function saveMascot(kind: MascotKind, data: Buffer): Promise<void> {
  const file = mascotFile(kind);
  await mkdir(path.dirname(file), { recursive: true, mode: 0o700 });
  // Written beside the old picture, then swapped in, so a reader never sees half a file.
  const temporary = `${file}.${process.pid}.${Date.now()}.tmp`;
  await writeFile(temporary, data, { mode: 0o600 });
  await rename(temporary, file);
}

export async function readMascot(kind: MascotKind): Promise<Buffer | null> {
  try {
    return await readFile(mascotFile(kind));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw error;
  }
}

export async function removeMascots(): Promise<void> {
  await Promise.all(mascotKinds.map((kind) => rm(mascotFile(kind), { force: true })));
}
