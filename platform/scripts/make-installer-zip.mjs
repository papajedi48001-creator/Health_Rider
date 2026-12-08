#!/usr/bin/env node
// Packs this version's source into health-rider-vX.Y.Z.zip for the /download page: the installer
// (install/install.sh, install.ps1, install.cmd), compose.install.yaml and everything they build from, under
// health-rider-vX.Y.Z/platform/ to match the install guide. Run in the Docker build stage before `npm run build`,
// so node_modules and build output are left out. Plain Node 22, no packages.
//   node scripts/make-installer-zip.mjs <output folder> [source folder]
import { mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { crc32, deflateRawSync } from 'node:zlib';

const skipFolders = new Set(['node_modules', '.next', '.git', 'test-results', 'playwright-report', 'coverage', '.npm-cache', '.docker', 'installer']);
const skipFile = (name) => (name.startsWith('.env') && !name.endsWith('.example')) || name === '.machine-id' || name.endsWith('.tsbuildinfo') || /\.(crt|pem|key|p12|pfx)$/i.test(name);

export function sourceFiles(root, folder = '') {
  const files = [];
  for (const entry of readdirSync(path.join(root, folder), { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    const relative = folder ? `${folder}/${entry.name}` : entry.name;
    if (entry.isDirectory()) {
      if (!skipFolders.has(entry.name)) files.push(...sourceFiles(root, relative));
    } else if (entry.isFile() && !skipFile(entry.name)) {
      files.push(relative);
    }
  }
  return files;
}

// A minimal ZIP writer: deflated entries, UTF-8 names, Unix modes so install.sh stays executable.
export function zip(entries) {
  const locals = [];
  const centrals = [];
  let offset = 0;
  // 2026-01-01 00:00 in DOS format; fixed so the same source gives the same file.
  const dosTime = 0;
  const dosDate = ((2026 - 1980) << 9) | (1 << 5) | 1;
  for (const { name, data, mode } of entries) {
    const nameBytes = Buffer.from(name, 'utf8');
    const packed = deflateRawSync(data, { level: 9 });
    const crc = crc32(data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x0800, 6); // names are UTF-8
    local.writeUInt16LE(8, 8); // deflate
    local.writeUInt16LE(dosTime, 10);
    local.writeUInt16LE(dosDate, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(packed.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(nameBytes.length, 26);
    locals.push(local, nameBytes, packed);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE((3 << 8) | 20, 4); // made by Unix, so the mode below is read
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0x0800, 8);
    central.writeUInt16LE(8, 10);
    central.writeUInt16LE(dosTime, 12);
    central.writeUInt16LE(dosDate, 14);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(packed.length, 20);
    central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(nameBytes.length, 28);
    central.writeUInt32LE(((0o100000 | mode) << 16) >>> 0, 38);
    central.writeUInt32LE(offset, 42);
    centrals.push(central, nameBytes);
    offset += local.length + nameBytes.length + packed.length;
  }
  const directory = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(directory.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, directory, end]);
}

export function makeInstallerZip(source, output) {
  const version = JSON.parse(readFileSync(path.join(source, 'releases.json'), 'utf8')).releases[0].version;
  const top = `health-rider-v${version}`;
  const entries = sourceFiles(source).map((file) => ({
    name: `${top}/platform/${file}`,
    data: readFileSync(path.join(source, file)),
    mode: file.endsWith('.sh') || (statSync(path.join(source, file)).mode & 0o111) ? 0o755 : 0o644,
  }));
  mkdirSync(output, { recursive: true });
  const file = path.join(output, `${top}.zip`);
  writeFileSync(file, zip(entries));
  return { file, version, count: entries.length };
}

if (process.argv[1] && import.meta.url.endsWith(path.basename(process.argv[1]))) {
  const [output, source = process.cwd()] = process.argv.slice(2);
  if (!output) {
    console.error('ใช้: node scripts/make-installer-zip.mjs <output folder> [source folder]');
    process.exit(2);
  }
  const made = makeInstallerZip(path.resolve(source), path.resolve(output));
  console.log(`${made.file}: ${made.count} files, version ${made.version}`);
}
