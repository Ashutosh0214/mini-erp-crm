import { Router } from 'express';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { prisma } from './db';
import { allow, HttpError } from './middleware';
import { id, pagination } from './validation';
import { available, changeInventory, lockProduct } from './inventory';
const quantity = z.number().int().min(1).max(2147483647);
const text = z.string().trim().min(1).max(255);
export const workOrderInput = z.object({ locationId: id, productId: id, requiredQuantity: quantity, assignedUserId: id }).strict();
export const transferInput = z.object({ sourceLocationId: id, destinationLocationId: id, productId: id, batch: text, quantity }).strict().refine(v => v.sourceLocationId !== v.destinationLocationId, 'Source and destination must differ');
export const orderInput = z.object({ idempotencyKey: text, items: z.array(z.object({ inventoryId: id, quantity }).strict()).min(1).max(100) }).strict().refine(v => new Set(v.items.map(i => i.inventoryId)).size === v.items.length, 'Duplicate inventory buckets are not allowed');
export const caseStudyRouter = Router();
const r = caseStudyRouter;
const operations = allow('Operations', 'Warehouse');
const readers = allow('Operations', 'Warehouse', 'Sales');
const sort = [{ createdAt: 'desc' as const }, { id: 'asc' as const }];
const pageResult = (data: unknown[], total: number, page: number, limit: number) => ({ data, total, page, limit, totalPages: Math.ceil(total / limit) });
r.get('/work-order-assignees', operations, async (_req, res) => {
  // Only the fields needed by the assignment picker; never expose password hashes.
  res.json(await prisma.user.findMany({ where: { role: { in: ['Admin', 'Operations', 'Warehouse'] } }, select: { id: true, email: true, role: true }, orderBy: { email: 'asc' } }));
});
r.get('/locations', readers, async (_req, res) => { res.json(await prisma.location.findMany({ orderBy: { name: 'asc' } })); });
r.post('/inventory/movements', operations, async (req, res) => {
  const input = z.object({ productId: id, locationId: id, batch: text, quantity, type: z.enum(['IN', 'OUT']), reason: z.string().trim().min(1).max(2000), idempotencyKey: text }).strict().parse(req.body);
  res.status(201).json(await prisma.$transaction(async tx => {
    await lockProduct(tx, input.productId);
    await tx.location.findUniqueOrThrow({ where: { id: input.locationId } });
    const key = { productId: input.productId, locationId: input.locationId, batch: input.batch };
    const bucket = input.type === 'IN'
      ? await tx.inventory.upsert({ where: { productId_locationId_batch: key }, create: key, update: {} })
      : await tx.inventory.findUniqueOrThrow({ where: { productId_locationId_batch: key } });
    return changeInventory(tx, { inventoryId: bucket.id, quantity: input.quantity, type: input.type, reason: input.reason, referenceType: 'Adjustment', referenceId: input.idempotencyKey, idempotencyKey: `adjustment:${input.idempotencyKey}`, createdBy: req.user.id });
  }));
});
r.get('/inventory', readers, async (req, res) => {
  const { page, limit } = pagination.parse(req.query);
  const where = { ...(req.query.productId ? { productId: id.parse(req.query.productId) } : {}), ...(req.query.locationId ? { locationId: id.parse(req.query.locationId) } : {}) };
  const [rows, total] = await Promise.all([prisma.inventory.findMany({ where, skip: (page - 1) * limit, take: limit, orderBy: sort, include: { product: true, location: true } }), prisma.inventory.count({ where })]);
  res.json(pageResult(rows.map(row => ({ ...row, availableQuantity: available(row) })), total, page, limit));
});
async function workOrderView<T extends { productId: string; locationId: string; requiredQuantity: number }>(row: T) {
  const sums = await prisma.inventory.aggregate({ where: { productId: row.productId, locationId: row.locationId }, _sum: { physicalQuantity: true, reservedQuantity: true } });
  const availableQuantity = (sums._sum.physicalQuantity ?? 0) - (sums._sum.reservedQuantity ?? 0);
  return { ...row, availableQuantity, shortageQuantity: Math.max(row.requiredQuantity - availableQuantity, 0) };
}
r.post('/work-orders', allow(), async (req, res) => {
  const data = workOrderInput.parse(req.body);
  const row = await prisma.$transaction(async tx => {
    await tx.product.findUniqueOrThrow({ where: { id: data.productId } });
    await tx.location.findUniqueOrThrow({ where: { id: data.locationId } });
    const assignee = await tx.user.findUniqueOrThrow({ where: { id: data.assignedUserId } });
    if (!['Admin', 'Operations', 'Warehouse'].includes(assignee.role)) throw new HttpError(400, 'Assign work orders to an Operations user or Admin');
    return tx.workOrder.create({ data: { ...data, workOrderNumber: `WO-${randomUUID()}`, createdBy: req.user.id } });
  });
  res.status(201).json(await workOrderView(row));
});
r.get('/work-orders', operations, async (req, res) => {
  const { page, limit } = pagination.parse(req.query);
  const [rows, total] = await Promise.all([prisma.workOrder.findMany({ skip: (page - 1) * limit, take: limit, orderBy: sort }), prisma.workOrder.count()]);
  res.json(pageResult(await Promise.all(rows.map(workOrderView)), total, page, limit));
});
r.get('/work-orders/:id', operations, async (req, res) => { res.json(await workOrderView(await prisma.workOrder.findUniqueOrThrow({ where: { id: id.parse(req.params.id) } }))); });
r.put('/work-orders/:id/status', operations, async (req, res) => {
  const workOrderId = id.parse(req.params.id);
  const { status } = z.object({ status: z.enum(['ASSIGNED', 'IN_PROGRESS', 'COMPLETED']) }).strict().parse(req.body);
  const row = await prisma.$transaction(async tx => {
    await tx.$queryRaw`SELECT id FROM "WorkOrder" WHERE id = ${workOrderId} FOR UPDATE`;
    const current = await tx.workOrder.findUniqueOrThrow({ where: { id: workOrderId } });
    if (req.user.role !== 'Admin' && current.assignedUserId !== req.user.id) throw new HttpError(403, 'Only the assigned user or Admin can update status');
    if (!((current.status === 'ASSIGNED' && status === 'IN_PROGRESS') || (current.status === 'IN_PROGRESS' && status === 'COMPLETED'))) throw new HttpError(409, 'Invalid work order status transition');
    return tx.workOrder.update({ where: { id: workOrderId }, data: { status } });
  });
  res.json(await workOrderView(row));
});
r.post('/transfers', operations, async (req, res) => {
  const data = transferInput.parse(req.body);
  res.status(201).json(await prisma.$transaction(async tx => {
    await tx.product.findUniqueOrThrow({ where: { id: data.productId } });
    for (const locationId of [data.sourceLocationId, data.destinationLocationId]) await tx.location.findUniqueOrThrow({ where: { id: locationId } });
    return tx.internalTransfer.create({ data: { ...data, transferNumber: `TR-${randomUUID()}`, createdBy: req.user.id } });
  }));
});
r.get('/transfers', operations, async (req, res) => {
  const { page, limit } = pagination.parse(req.query);
  const [rows, total] = await Promise.all([prisma.internalTransfer.findMany({ skip: (page - 1) * limit, take: limit, orderBy: sort }), prisma.internalTransfer.count()]);
  res.json(pageResult(rows, total, page, limit));
});
r.get('/transfers/:id', operations, async (req, res) => { res.json(await prisma.internalTransfer.findUniqueOrThrow({ where: { id: id.parse(req.params.id) } })); });
for (const action of ['dispatch', 'receive'] as const) r.post(`/transfers/:id/${action}`, operations, async (req, res) => {
  const transferId = id.parse(req.params.id);
  res.json(await prisma.$transaction(async tx => {
    // The transfer row lock makes state validation and its stock effect indivisible.
    await tx.$queryRaw`SELECT id FROM "InternalTransfer" WHERE id = ${transferId} FOR UPDATE`;
    const transfer = await tx.internalTransfer.findUniqueOrThrow({ where: { id: transferId } });
    if (transfer.status !== (action === 'dispatch' ? 'REQUESTED' : 'DISPATCHED')) throw new HttpError(409, `Transfer cannot ${action} from ${transfer.status}`);
    await lockProduct(tx, transfer.productId);
    const bucketKey = { productId: transfer.productId, locationId: action === 'dispatch' ? transfer.sourceLocationId : transfer.destinationLocationId, batch: transfer.batch };
    const bucket = action === 'dispatch'
      ? await tx.inventory.findUnique({ where: { productId_locationId_batch: bucketKey } })
      : await tx.inventory.upsert({ where: { productId_locationId_batch: bucketKey }, create: bucketKey, update: {} });
    if (!bucket) throw new HttpError(409, 'No available source inventory for this batch');
    await changeInventory(tx, { inventoryId: bucket.id, quantity: transfer.quantity, type: action === 'dispatch' ? 'OUT' : 'IN', reason: `Transfer ${action}`, referenceType: 'InternalTransfer', referenceId: transfer.id, idempotencyKey: `transfer:${transfer.id}:${action}`, createdBy: req.user.id });
    return tx.internalTransfer.update({ where: { id: transfer.id }, data: action === 'dispatch' ? { status: 'DISPATCHED', dispatchedAt: new Date() } : { status: 'RECEIVED', receivedAt: new Date() } });
  }, { timeout: 15000 }));
});
r.post('/orders', allow('Sales'), async (req, res) => {
  const input = orderInput.parse(req.body);
  res.status(201).json(await prisma.$transaction(async tx => {
    const rows = await tx.inventory.findMany({ where: { id: { in: input.items.map(i => i.inventoryId) } } });
    if (rows.length !== input.items.length) throw new HttpError(404, 'Inventory bucket not found');
    // Stable product lock ordering avoids deadlocks across multi-line orders.
    // A competing request waits, then reads the newly committed reservation.
    for (const productId of [...new Set(rows.map(i => i.productId))].sort()) await lockProduct(tx, productId);
    const order = await tx.customerOrder.create({ data: { orderNumber: `CO-${randomUUID()}`, createdBy: req.user.id, idempotencyKey: input.idempotencyKey } });
    for (const item of [...input.items].sort((a, b) => a.inventoryId.localeCompare(b.inventoryId))) {
      const bucket = rows.find(row => row.id === item.inventoryId)!;
      await changeInventory(tx, { inventoryId: bucket.id, quantity: item.quantity, type: 'RESERVE', reason: 'Customer order reservation', referenceType: 'CustomerOrder', referenceId: order.id, idempotencyKey: `order:${order.id}:${bucket.id}`, createdBy: req.user.id });
      await tx.customerOrderItem.create({ data: { orderId: order.id, inventoryId: bucket.id, productId: bucket.productId, locationId: bucket.locationId, batch: bucket.batch, quantity: item.quantity } });
    }
    return tx.customerOrder.findUniqueOrThrow({ where: { id: order.id }, include: { items: true } });
  }, { timeout: 15000 }));
});
r.get('/orders', allow('Sales'), async (req, res) => {
  const { page, limit } = pagination.parse(req.query);
  const [rows, total] = await Promise.all([prisma.customerOrder.findMany({ skip: (page - 1) * limit, take: limit, orderBy: sort, include: { items: true } }), prisma.customerOrder.count()]);
  res.json(pageResult(rows, total, page, limit));
});
r.get('/orders/:id', allow('Sales'), async (req, res) => { res.json(await prisma.customerOrder.findUniqueOrThrow({ where: { id: id.parse(req.params.id) }, include: { items: true } })); });
