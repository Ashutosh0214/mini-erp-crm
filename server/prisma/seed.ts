import bcrypt from 'bcrypt';
import { Role } from '@prisma/client';
import { prisma } from '../src/db';
import { changeInventory, lockProduct } from '../src/inventory';
async function main() {
  for (const role of Object.values(Role)) {
    const email = `${role.toLowerCase()}@erp.com`;
    const passwordHash = await bcrypt.hash(`${role}@123`, 12);
    // Re-running demo seed must not reset existing passwords or roles.
    await prisma.user.upsert({ where: { email }, create: { email, passwordHash, role }, update: {} });
  }
  const admin = await prisma.user.findUniqueOrThrow({ where: { email: 'admin@erp.com' } });
  const locations = [];
  for (const [name, code] of [['Ranchi Warehouse', 'RNC'], ['Kolkata Warehouse', 'CCU']]) {
    locations.push(await prisma.location.upsert({ where: { name }, create: { name, code }, update: {} }));
  }
  for (const [productName, sku, unitPrice] of [['Wireless Mouse', 'WM-001', 599], ['Keyboard', 'KB-001', 999]] as const) {
    const product = await prisma.product.upsert({ where: { sku }, create: { productName, sku, unitPrice, category: 'Computer Accessories', warehouseLocation: 'Ranchi Warehouse' }, update: {} });
    for (const [index, location] of locations.entries()) {
      await prisma.$transaction(async tx => {
        await lockProduct(tx, product.id);
        const batch = sku === 'WM-001' ? 'WM-BATCH-001' : 'KB-BATCH-001';
        const key = { productId: product.id, locationId: location.id, batch };
        if (await tx.inventory.findUnique({ where: { productId_locationId_batch: key } })) return;
        const bucket = await tx.inventory.create({ data: key });
        await changeInventory(tx, { inventoryId: bucket.id, quantity: index === 0 ? 100 : 80, type: 'IN', reason: 'Demo opening inventory', referenceType: 'Seed', referenceId: bucket.id, idempotencyKey: `seed:${bucket.id}`, createdBy: admin.id });
      });
    }
  }
  console.log('Seeded demo users, Ranchi/Kolkata locations, Wireless Mouse and Keyboard. Existing records preserved.');
}
main().catch(error => { console.error(error); process.exitCode = 1; }).finally(() => prisma.$disconnect());
