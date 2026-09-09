import { z } from 'zod';
const text = z.string().trim().min(1).max(255);
export const id = z.string().uuid();
const stock = z.number().int().min(0).max(2147483647);
const date = z.union([z.iso.date(), z.iso.datetime({ offset: true })]).transform(v => new Date(v)).nullable();
export const pagination = z.object({ page: z.coerce.number().int().min(1).max(1000000).default(1), limit: z.coerce.number().int().min(1).max(100).default(20), search: z.string().trim().max(255).default('') });
export const customerInput = z.object({ customerName: text, mobile: text, email: z.email().max(255), businessName: text, gstNumber: text.nullable().optional(), customerType: z.enum(['Retail', 'Wholesale', 'Distributor']), address: z.string().trim().min(1).max(2000), status: z.enum(['Lead', 'Active', 'Inactive']).default('Lead'), followUpDate: date.optional(), notes: z.string().max(10000).default('') }).strict();
export const followupInput = z.object({ notes: z.string().trim().min(1).max(10000), followUpDate: date.optional() }).strict();
export const productInput = z.object({ productName: text, sku: text, category: text, unitPrice: z.number().min(0).max(9999999999.99).refine(v => Math.abs(v * 100 - Math.round(v * 100)) < 0.0001, 'Use at most two decimal places'), currentStock: stock.default(0), minimumStock: stock.default(0), warehouseLocation: text }).strict();
export const movementInput = z.object({ productId: id, quantity: stock.min(1), movementType: z.enum(['IN', 'OUT']), reason: z.string().trim().min(1).max(2000) }).strict();
export const challanInput = z.object({ customerId: id, items: z.array(z.object({ productId: id, quantity: stock.min(1) }).strict()).min(1).max(100) }).strict().refine(v => new Set(v.items.map(i => i.productId)).size === v.items.length, 'Duplicate products are not allowed').refine(v => v.items.reduce((sum, i) => sum + i.quantity, 0) <= 2147483647, 'Total quantity is too large');
// Creation defaults must never overwrite omitted fields in a partial update.
export const customerUpdateInput = customerInput.extend({
  status: customerInput.shape.status.removeDefault(),
  notes: customerInput.shape.notes.removeDefault(),
}).partial();
export const productUpdateInput = productInput.extend({
  currentStock: productInput.shape.currentStock.removeDefault(),
  minimumStock: productInput.shape.minimumStock.removeDefault(),
}).partial();
