import express from 'express';
import cors from 'cors';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { prisma } from './db';
import { authenticate, allow, errorHandler, HttpError, jwtSecret } from './middleware';
import { customerInput, customerUpdateInput, followupInput, productInput, productUpdateInput, movementInput, challanInput, pagination, id } from './validation';
import { lockProduct, moveStock } from './inventory';
import { caseStudyRouter } from './case-study';
export const app = express();
if (process.env.NODE_ENV === 'development') {
  app.use('/api', (req, res, next) => {
    const start = performance.now();
    res.once('finish', () => console.info(req.method + ' ' + req.originalUrl.split('?')[0] + ' - ' + Math.round(performance.now() - start) + 'ms'));
    next();
  });
}
app.use(cors({ origin: process.env.CORS_ORIGIN ?? 'http://localhost:5173' }));
app.use(express.json({ limit: '1mb' }));
app.get('/api/health', (_req, res) => { res.json({ status: 'ok' }); });
app.post('/api/auth/login', async (req, res) => {
  const input = z.object({ email: z.email().transform(v => v.toLowerCase()), password: z.string().min(1).max(72) }).strict().parse(req.body);
  const user = await prisma.user.findUnique({ where: { email: input.email } });
  if (!user || !await bcrypt.compare(input.password, user.passwordHash)) throw new HttpError(401, 'Invalid email or password');
  const token = jwt.sign({ role: user.role }, jwtSecret!, { subject: user.id, expiresIn: '8h', algorithm: 'HS256' });
  res.json({ token, user: { id: user.id, email: user.email, role: user.role } });
});
app.use('/api', authenticate);
app.use('/api', caseStudyRouter);
app.post('/api/customers', allow('Sales'), async (req, res) => { res.status(201).json(await prisma.customer.create({ data: customerInput.parse(req.body) })); });
app.get('/api/customers', async (req, res) => {
  const { page, limit, search } = pagination.parse(req.query);
  const where = !search ? {} : { OR: ['customerName', 'mobile', 'email', 'businessName'].map(field => ({ [field]: { contains: search, mode: 'insensitive' as const } })) };
  const [data, total] = await Promise.all([prisma.customer.findMany({ where, skip: (page - 1) * limit, take: limit, orderBy: [{ createdAt: 'desc' }, { id: 'asc' }] }), prisma.customer.count({ where })]);
  res.json({ data, total, page, limit, totalPages: Math.ceil(total / limit) });
});
app.get('/api/customers/:id', async (req, res) => { res.json(await prisma.customer.findUniqueOrThrow({ where: { id: id.parse(req.params.id) }, include: { followups: { orderBy: { createdAt: 'desc' } } } })); });
app.put('/api/customers/:id', allow('Sales'), async (req, res) => { res.json(await prisma.customer.update({ where: { id: id.parse(req.params.id) }, data: customerUpdateInput.parse(req.body) })); });
app.post('/api/customers/:id/followups', allow('Sales'), async (req, res) => {
  const customerId = id.parse(req.params.id);
  const data = followupInput.parse(req.body);
  const followup = await prisma.$transaction(async tx => {
    await tx.customer.update({ where: { id: customerId }, data: { ...(data.followUpDate !== undefined ? { followUpDate: data.followUpDate } : {}) } });
    return tx.followUp.create({ data: { ...data, customerId, createdBy: req.user.id } });
  });
  res.status(201).json(followup);
});
app.post('/api/products', allow('Warehouse'), async (req, res) => {
  const data = productInput.parse(req.body);
  const product = await prisma.$transaction(async tx => {
    const product = await tx.product.create({ data: { ...data, currentStock: 0 } });
    if (data.currentStock > 0) await moveStock(tx, { productId: product.id, quantity: data.currentStock, movementType: 'IN', reason: 'Opening stock', createdBy: req.user.id });
    return tx.product.findUniqueOrThrow({ where: { id: product.id } });
  });
  res.status(201).json(product);
});
app.get('/api/products', async (req, res) => {
  const { page, limit, search } = pagination.parse(req.query);
  const where = !search ? {} : { OR: ['productName', 'sku', 'category'].map(field => ({ [field]: { contains: search, mode: 'insensitive' as const } })) };
  const [data, total] = await Promise.all([prisma.product.findMany({ where, skip: (page - 1) * limit, take: limit, orderBy: [{ createdAt: 'desc' }, { id: 'asc' }] }), prisma.product.count({ where })]);
  res.json({ data, total, page, limit, totalPages: Math.ceil(total / limit) });
});
app.get('/api/products/:id', async (req, res) => { res.json(await prisma.product.findUniqueOrThrow({ where: { id: id.parse(req.params.id) } })); });
app.put('/api/products/:id', allow('Warehouse'), async (req, res) => {
  const productId = id.parse(req.params.id);
  const { currentStock, ...data } = productUpdateInput.parse(req.body);
  res.json(await prisma.$transaction(async tx => {
    const product = await lockProduct(tx, productId);
    if (currentStock !== undefined && currentStock !== product.currentStock) {
      await moveStock(tx, { productId, quantity: Math.abs(currentStock - product.currentStock), movementType: currentStock > product.currentStock ? 'IN' : 'OUT', reason: 'Product stock adjustment', createdBy: req.user.id });
    }
    return tx.product.update({ where: { id: productId }, data });
  }));
});
app.get('/api/stock-movements', async (req, res) => {
  const { page, limit } = pagination.parse(req.query);
  const where = req.query.productId === undefined ? {} : { productId: id.parse(req.query.productId) };
  const [data, total] = await Promise.all([prisma.stockMovement.findMany({ where, skip: (page - 1) * limit, take: limit, orderBy: [{ createdAt: 'desc' }, { id: 'asc' }] }), prisma.stockMovement.count({ where })]);
  res.json({ data, total, page, limit, totalPages: Math.ceil(total / limit) });
});
app.post('/api/stock-movements', allow('Warehouse'), async (req, res) => {
  const data = movementInput.parse(req.body);
  const idempotencyKey = z.string().trim().min(1).max(255).optional().parse(req.get('Idempotency-Key'));
  res.status(201).json(await prisma.$transaction(tx => moveStock(tx, { ...data, idempotencyKey, createdBy: req.user.id })));
});
app.post('/api/challans', allow('Sales'), async (req, res) => {
  const input = challanInput.parse(req.body);
  const challan = await prisma.$transaction(async tx => {
    await tx.customer.findUniqueOrThrow({ where: { id: input.customerId }, select: { id: true } });
    const items = [];
    for (const item of [...input.items].sort((a, b) => a.productId.localeCompare(b.productId))) {
      const product = await lockProduct(tx, item.productId);
      items.push({ ...item, productNameSnapshot: product.productName, skuSnapshot: product.sku, unitPriceSnapshot: product.unitPrice });
    }
    const year = new Date().getUTCFullYear();
    const counter = await tx.challanCounter.upsert({ where: { year }, create: { year, value: 1 }, update: { value: { increment: 1 } } });
    return tx.challan.create({ data: { challanNumber: `CH-${year}-${String(counter.value).padStart(4, '0')}`, customerId: input.customerId, totalQuantity: items.reduce((n, i) => n + i.quantity, 0), createdBy: req.user.id, items: { create: items } }, include: { items: true } });
  });
  res.status(201).json(challan);
});
app.get('/api/challans', async (req, res) => {
  const { page, limit } = pagination.parse(req.query);
  const [data, total] = await Promise.all([prisma.challan.findMany({ skip: (page - 1) * limit, take: limit, orderBy: [{ createdAt: 'desc' }, { id: 'asc' }], include: { customer: true, items: true } }), prisma.challan.count()]);
  res.json({ data, total, page, limit, totalPages: Math.ceil(total / limit) });
});
app.get('/api/challans/:id', async (req, res) => { res.json(await prisma.challan.findUniqueOrThrow({ where: { id: id.parse(req.params.id) }, include: { customer: true, items: true } })); });
app.post('/api/challans/:id/confirm', allow('Sales'), async (req, res) => {
  const challanId = id.parse(req.params.id);
  res.json(await prisma.$transaction(async tx => {
    // Lock the challan to prevent two confirmations from issuing stock twice.
    await tx.$queryRaw`SELECT id FROM "Challan" WHERE id = ${challanId} FOR UPDATE`;
    const challan = await tx.challan.findUniqueOrThrow({ where: { id: challanId }, include: { items: true } });
    if (challan.status !== 'Draft') throw new HttpError(409, 'Only Draft challans can be confirmed');
    const items = [...challan.items].sort((a, b) => a.productId.localeCompare(b.productId));
    // Lock in a stable order, then validate every product before changing any stock.
    for (const item of items) {
      const product = await lockProduct(tx, item.productId);
      if (product.currentStock < item.quantity) throw new HttpError(409, `Insufficient stock for ${product.sku}`);
    }
    for (const item of items) await moveStock(tx, { productId: item.productId, quantity: item.quantity, movementType: 'OUT', reason: `Challan ${challan.challanNumber}`, createdBy: req.user.id });
    return tx.challan.update({ where: { id: challanId }, data: { status: 'Confirmed' }, include: { items: true } });
  }, { timeout: 15000 }));
});
app.use((_req, _res) => { throw new HttpError(404, 'Route not found'); });
app.use(errorHandler);
