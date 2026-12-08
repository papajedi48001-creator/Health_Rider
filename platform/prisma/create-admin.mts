// Creates the first admin account of a new installation. Run once by the installer (install/install.sh or
// install.ps1) after migrations: `npm run db:create-admin`. Does nothing when an admin already exists, so
// running the installer again never resets anyone's password.
import bcrypt from 'bcryptjs';
import { ulid } from 'ulidx';
import { createPrismaClient } from '../src/lib/prisma-client.mjs';

const prisma = createPrismaClient();

async function main() {
  const username = (process.env.INITIAL_ADMIN_USERNAME ?? 'admin').trim();
  const password = process.env.INITIAL_ADMIN_PASSWORD ?? '';
  if (!/^[a-z0-9._-]{3,100}$/i.test(username)) throw new Error('INITIAL_ADMIN_USERNAME must be 3-100 letters, digits, dot, dash or underscore');
  if (password.length < 12) throw new Error('INITIAL_ADMIN_PASSWORD must be at least 12 characters');

  const existing = await prisma.user.findFirst({ where: { OR: [{ role: 'admin' }, { roleGrants: { some: { role: 'admin' } } }] }, select: { username: true } });
  if (existing) {
    console.log(`An admin account already exists (${existing.username}); nothing created`);
    return;
  }
  if (await prisma.user.findUnique({ where: { username }, select: { id: true } })) throw new Error(`The username ${username} is taken by a non-admin account`);

  // The first sign-in must set a new password, so the one the installer printed stops working.
  const user = await prisma.user.create({
    data: {
      id: ulid(), username, displayName: 'ผู้ดูแลระบบ', role: 'admin', passwordHash: await bcrypt.hash(password, 12), mustChangePassword: true,
      roleGrants: { create: [{ role: 'admin' }] },
    },
    select: { username: true },
  });
  console.log(`Created admin account ${user.username}`);
}

main()
  .catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
