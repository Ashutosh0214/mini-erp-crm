import { Prisma } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { HttpError } from './middleware';
export const available = (row: { physicalQuantity: number; reservedQuantity: number }) => row.physicalQuantity - row.reservedQuantity;
export async function lockProduct(tx: Prisma.TransactionClient, productId: string) {
  const rows = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM "Product" WHERE id = ${productId} FOR UPDATE`;
  if (!rows.length) throw new HttpError(404, 'Product not found');
  return tx.product.findUniqueOrThrow({ where: { id: productId } });
}
// All writers lock products before buckets, in sorted product order for multi-item
// operations. Waiting requests read committed quantities after the lock is granted.
export async function lockInventory(tx: Prisma.TransactionClient, inventoryId: string) {
  const row = await tx.inventory.findUniqueOrThrow({ where: { id: inventoryId } });
  await lockProduct(tx, row.productId);
  await tx.$queryRaw`SELECT id FROM "Inventory" WHERE id = ${inventoryId} FOR UPDATE`;
  return tx.inventory.findUniqueOrThrow({ where: { id: inventoryId } });
}
export async function syncStock(tx: Prisma.TransactionClient, productId: string) {
  const sum = await tx.inventory.aggregate({ where: { productId }, _sum: { physicalQuantity: true } });
  const currentStock = sum._sum.physicalQuantity ?? 0;
  if (currentStock > 2147483647) throw new HttpError(400, 'Total stock exceeds supported maximum');
  await tx.product.update({ where: { id: productId }, data: { currentStock } });
}
export async function changeInventory(tx: Prisma.TransactionClient, input: {
  inventoryId: string; quantity: number; type: 'IN' | 'OUT' | 'RESERVE'; reason: string;
  referenceType: string; referenceId: string; idempotencyKey: string; createdBy: string;
}) {
  if (!Number.isInteger(input.quantity) || input.quantity <= 0 || input.quantity > 2147483647) throw new HttpError(400, 'Quantity must be a positive integer');
  const row = await lockInventory(tx, input.inventoryId);
  if (input.type !== 'IN' && available(row) < input.quantity) throw new HttpError(409, 'Insufficient available inventory');
  if (input.type === 'IN' && row.physicalQuantity + input.quantity > 2147483647) throw new HttpError(400, 'Stock exceeds supported maximum');
  // Unique movement key and quantity change commit together or both roll back.
  const movement = await tx.inventoryTransaction.create({ data: input });
  await tx.inventory.update({ where: { id: row.id }, data: input.type === 'RESERVE'
    ? { reservedQuantity: { increment: input.quantity } }
    : { physicalQuantity: { increment: input.type === 'IN' ? input.quantity : -input.quantity } } });
  if (input.type !== 'RESERVE') await syncStock(tx, row.productId);
  return movement;
}
export async function moveStock(tx: Prisma.TransactionClient, data: { productId: string; quantity: number; movementType: 'IN' | 'OUT'; reason: string; createdBy: string; idempotencyKey?: string }) {
  const product = await lockProduct(tx, data.productId);
  const { idempotencyKey = randomUUID(), ...legacyData } = data;
  const movement = await tx.stockMovement.create({ data: { ...legacyData, idempotencyKey } });
  let remaining = data.quantity;
  let buckets = await tx.inventory.findMany({ where: { productId: product.id }, orderBy: { id: 'asc' } });
  if (data.movementType === 'IN') {
    const location = await tx.location.upsert({ where: { name: product.warehouseLocation }, create: { name: product.warehouseLocation }, update: {} });
    buckets = [await tx.inventory.upsert({ where: { productId_locationId_batch: { productId: product.id, locationId: location.id, batch: 'LEGACY' } }, create: { productId: product.id, locationId: location.id, batch: 'LEGACY' }, update: {} })];
  }
  for (const bucket of buckets) {
    const quantity = data.movementType === 'IN' ? remaining : Math.min(remaining, available(bucket));
    if (quantity > 0) await changeInventory(tx, { inventoryId: bucket.id, quantity, type: data.movementType, reason: data.reason, createdBy: data.createdBy, referenceType: 'StockMovement', referenceId: movement.id, idempotencyKey: `legacy:${idempotencyKey}:${bucket.id}` });
    remaining -= quantity;
    if (!remaining) break;
  }
  if (remaining) throw new HttpError(409, 'Insufficient available inventory');
  return movement;
}
