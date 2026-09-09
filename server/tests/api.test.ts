import test from 'node:test';
import assert from 'node:assert/strict';
import { customerUpdateInput, productUpdateInput } from '../src/validation';
test('partial updates preserve omitted stock and customer fields', () => {
  assert.deepEqual(productUpdateInput.parse({ productName: 'Updated' }), { productName: 'Updated' });
  assert.deepEqual(customerUpdateInput.parse({ customerName: 'Updated' }), { customerName: 'Updated' });
  assert.deepEqual(productUpdateInput.parse({ currentStock: 0 }), { currentStock: 0 });
});
process.env.DATABASE_URL ??= 'postgresql://postgres:postgres@localhost:5432/mini_erp';
process.env.JWT_SECRET ??= 'test-only-secret-with-at-least-32-characters';
test('public health, authentication and request validation', async () => {
  const { app } = await import('../src/app');
  const server = app.listen(0);
  await new Promise<void>(resolve => server.once('listening', resolve));
  const address = server.address() as { port: number };
  const base = `http://127.0.0.1:${address.port}`;
  try {
    assert.equal((await fetch(`${base}/api/health`)).status, 200);
    assert.equal((await fetch(`${base}/api/customers`)).status, 401);
    assert.equal((await fetch(`${base}/api/products`, { headers: { Authorization: 'Bearer invalid' } })).status, 401);
    assert.equal((await fetch(`${base}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })).status, 400);
    assert.equal((await fetch(`${base}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{' })).status, 400);
  } finally { await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve())); }
});
