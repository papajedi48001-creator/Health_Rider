import { spawnSync } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, expect, test } from 'vitest';
import { makeInstallerZip } from '../../scripts/make-installer-zip.mjs';

const hasPython = spawnSync('python3', ['--version']).status === 0;
let root = '';

afterEach(() => rmSync(root, { recursive: true, force: true }));

test.skipIf(!hasPython)('packs the source under health-rider-vX.Y.Z/platform without secrets or build output', () => {
  root = mkdtempSync(path.join(tmpdir(), 'zip-'));
  const source = path.join(root, 'src');
  for (const folder of ['install', 'node_modules/x', '.next', 'prisma']) mkdirSync(path.join(source, folder), { recursive: true });
  writeFileSync(path.join(source, 'releases.json'), JSON.stringify({ releases: [{ version: '1.19.0' }] }));
  writeFileSync(path.join(source, 'install/install.sh'), '#!/bin/sh\necho ติดตั้ง\n');
  chmodSync(path.join(source, 'install/install.sh'), 0o755);
  writeFileSync(path.join(source, 'prisma/schema.prisma'), 'x');
  writeFileSync(path.join(source, '.env.install'), 'SECRET=1');
  writeFileSync(path.join(source, '.env.production.example'), 'X=');
  writeFileSync(path.join(source, 'node_modules/x/index.js'), 'x');
  writeFileSync(path.join(source, '.next/build'), 'x');
  writeFileSync(path.join(source, 'health-rider-root-ca.crt'), 'x');
  writeFileSync(path.join(source, 'private-key.pem'), 'x');

  const made = makeInstallerZip(source, path.join(root, 'out'));
  expect(made).toMatchObject({ version: '1.19.0', count: 4 });
  const check = spawnSync('python3', ['-c', `
import zipfile, sys
z = zipfile.ZipFile(sys.argv[1])
assert z.testzip() is None
for info in z.infolist(): print(info.filename, oct(info.external_attr >> 16))
print(z.read('health-rider-v1.19.0/platform/install/install.sh').decode())
`, made.file], { encoding: 'utf8' });
  expect(check.status, check.stderr).toBe(0);
  expect(check.stdout).toContain('health-rider-v1.19.0/platform/install/install.sh 0o100755');
  expect(check.stdout).toContain('health-rider-v1.19.0/platform/.env.production.example 0o100644');
  expect(check.stdout).toContain('echo ติดตั้ง');
  expect(check.stdout).not.toMatch(/\.env\.install|node_modules|\.next|\.crt|\.pem/);
});
