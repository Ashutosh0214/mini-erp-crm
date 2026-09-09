import bcrypt from 'bcrypt';
import { Role } from '@prisma/client';
import { prisma } from '../src/db';
async function main() {
  for (const role of Object.values(Role)) {
    const email = `${role.toLowerCase()}@erp.com`;
    const passwordHash = await bcrypt.hash(`${role}@123`, 12);
    await prisma.user.upsert({ where: { email }, create: { email, passwordHash, role }, update: { role, passwordHash } });
  }
  console.log('Seeded Admin, Sales, Warehouse and Accounts users.');
}
main().catch(error => { console.error(error); process.exitCode = 1; }).finally(() => prisma.$disconnect());
