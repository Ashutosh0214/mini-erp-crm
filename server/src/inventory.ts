import { Prisma } from '@prisma/client';
import { HttpError } from './middleware';
export async function lockProduct(tx: Prisma.TransactionClient, productId: string) {
  const rows = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM "Product" WHERE id = ${productId} FOR UPDATE`;
  if (!rows.length) throw new HttpError(404, 'Product not found');
  return tx.product.findUniqueOrThrow({ where: { id: productId } });
}
export async function moveStock(tx: Prisma.TransactionClient, data: { productId: string; quantity: number; movementType: 'IN' | 'OUT'; reason: string; createdBy: string }) {
  const product = await lockProduct(tx, data.productId);
  const nextStock = product.currentStock + (data.movementType === 'IN' ? data.quantity : -data.quantity);
  if (nextStock < 0) throw new HttpError(409, `Insufficient stock for ${product.sku}`);
  if (nextStock > 2147483647) throw new HttpError(400, 'Stock exceeds supported maximum');
  await tx.product.update({ where: { id: data.productId }, data: { currentStock: nextStock } });
  return tx.stockMovement.create({ data });
}
