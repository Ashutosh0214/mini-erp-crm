import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile, readdir, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { createServer } from 'node:net';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { join } from 'node:path';
import { Pool } from 'pg';
import jwt from 'jsonwebtoken';

// Never use DATABASE_URL/.env for tests. Native runs allocate their own database;
// the default native PostgreSQL cluster lives in a fresh temporary directory.
test('Case Study 2 database and HTTP integration', { timeout: 120000 }, async t => {
  let sql: (query: string, values?: unknown[]) => Promise<any>;
  let cleanupDatabase: () => Promise<void>;
  let nativeAdmin: Pool | undefined;
  let nativePool: Pool | undefined;
  if (process.env.TEST_DATABASE_URL) {
    const name = `erp_test_${randomUUID().replaceAll('-', '')}`;
    nativeAdmin = new Pool({ connectionString: process.env.TEST_DATABASE_URL });
    await nativeAdmin.query(`CREATE DATABASE "${name}"`);
    const url = new URL(process.env.TEST_DATABASE_URL);
    url.pathname = `/${name}`;
    process.env.DATABASE_URL = url.toString();
    nativePool = new Pool({ connectionString: url.toString() });
    sql = (query, values) => nativePool!.query(query, values);
    cleanupDatabase = async () => {
      await nativePool!.end();
      await nativeAdmin!.query(`DROP DATABASE "${name}"`);
      await nativeAdmin!.end();
    };
  } else {
    const { default: EmbeddedPostgres } = await import('embedded-postgres');
    const directory = await mkdtemp(join(tmpdir(), 'mini-erp-test-'));
    const probe = createServer();
    await new Promise<void>(resolve => probe.listen(0, '127.0.0.1', resolve));
    const port = (probe.address() as { port: number }).port;
    await new Promise<void>(resolve => probe.close(() => resolve()));
    // Synchronous disk I/O avoids detached PG18 I/O workers after Windows teardown.
    // Database sessions, row locking and transactional concurrency remain enabled.
    const cluster = new EmbeddedPostgres({ databaseDir: join(directory, 'data'), port, user: 'postgres', password: 'test-only-password', persistent: true, postgresFlags: ['-h', '127.0.0.1', '-c', 'io_method=sync'], onLog: () => {}, onError: () => {} });
    await cluster.initialise();
    await cluster.start();
    process.env.DATABASE_URL = `postgresql://postgres:test-only-password@127.0.0.1:${port}/postgres`;
    nativePool = new Pool({ connectionString: process.env.DATABASE_URL });
    sql = (query, values) => nativePool!.query(query, values);
    cleanupDatabase = async () => {
      await nativePool!.end();
      await cluster.stop();
      // Only remove the unique directory returned by mkdtemp for this test run.
      await rm(directory, { recursive: true, force: true });
    };
  }
  process.env.JWT_SECRET = 'case-study-integration-test-secret-at-least-32';
  let prisma: typeof import('../src/db').prisma | undefined;
  let server: ReturnType<typeof import('../src/app').app.listen> | undefined;
  try {
    const migrationRoot = join(__dirname, '../prisma/migrations');
    const migrations = (await readdir(migrationRoot)).filter(name => /^\d/.test(name)).sort();
    for (const migration of migrations.slice(0, -1)) await sql(await readFile(join(migrationRoot, migration, 'migration.sql'), 'utf8'));
    const migratedProduct = randomUUID();
    await sql('INSERT INTO "Product" (id,"productName",sku,category,"unitPrice","currentStock","warehouseLocation","updatedAt") VALUES ($1,\'Legacy item\',$1,\'Legacy\',10,37,\'Old Warehouse\',CURRENT_TIMESTAMP)', [migratedProduct]);
    await sql(await readFile(join(migrationRoot, migrations.at(-1)!, 'migration.sql'), 'utf8'));
    ({ prisma } = await import('../src/db'));
    const db = prisma;
    const { app } = await import('../src/app');
    server = app.listen(0, '127.0.0.1');
    await new Promise<void>(resolve => server!.once('listening', resolve));
    const base = `http://127.0.0.1:${(server.address() as { port: number }).port}/api`;
    const users = {} as Record<string, { id: string; token: string }>;
    for (const role of ['Admin', 'Operations', 'Sales', 'Warehouse', 'Accounts'] as const) {
      const user = await db.user.create({ data: { email: `${role}@test.local`, passwordHash: 'unused', role } });
      users[role] = { id: user.id, token: jwt.sign({}, process.env.JWT_SECRET, { subject: user.id }) };
    }
    const request = async (method: string, path: string, body?: unknown, role = 'Admin', headers = {}) => {
      const response = await fetch(base + path, { method, headers: { 'Content-Type': 'application/json', ...(role ? { Authorization: `Bearer ${users[role].token}` } : {}), ...headers }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
      return { status: response.status, body: await response.json() as any };
    };
    const fixture = async (physicalQuantity = 100, reservedQuantity = 0) => {
      const product = await db.product.create({ data: { productName: 'Wireless Mouse', sku: randomUUID(), category: 'Accessories', unitPrice: 10, warehouseLocation: 'Test warehouse', currentStock: physicalQuantity } });
      const source = await db.location.create({ data: { name: randomUUID() } });
      const destination = await db.location.create({ data: { name: randomUUID() } });
      const inventory = await db.inventory.create({ data: { productId: product.id, locationId: source.id, batch: 'WM-BATCH-001', physicalQuantity, reservedQuantity } });
      return { product, source, destination, inventory };
    };
    const reserve = (inventoryId: string, quantity: number, idempotencyKey = randomUUID()) => request('POST', '/orders', { idempotencyKey, items: [{ inventoryId, quantity }] }, 'Sales');
    const transfer = async (f: Awaited<ReturnType<typeof fixture>>, quantity: number) => {
      const response = await request('POST', '/transfers', { productId: f.product.id, sourceLocationId: f.source.id, destinationLocationId: f.destination.id, batch: f.inventory.batch, quantity }, 'Operations');
      assert.equal(response.status, 201, JSON.stringify(response.body));
      return response.body;
    };
    await t.test('migration preserves existing physical stock in a location and LEGACY batch', async () => {
      const bucket = await db.inventory.findFirstOrThrow({ where: { productId: migratedProduct } });
      assert.equal(bucket.physicalQuantity, 37);
      assert.equal(bucket.reservedQuantity, 0);
      assert.equal(bucket.batch, 'LEGACY');
      assert.equal((await db.location.findUniqueOrThrow({ where: { id: bucket.locationId } })).name, 'Old Warehouse');
    });
    await t.test('1: cannot reserve more than available; reservation never reduces physical stock', async () => {
      const f = await fixture();
      assert.equal((await reserve(f.inventory.id, 60)).status, 201);
      assert.equal((await reserve(f.inventory.id, 41)).status, 409);
      const row = await db.inventory.findUniqueOrThrow({ where: { id: f.inventory.id } });
      assert.equal(row.physicalQuantity, 100);
      assert.equal(row.reservedQuantity, 60);
      const result = await request('GET', `/inventory?productId=${f.product.id}`);
      assert.equal(result.body.data[0].availableQuantity, 40);
    });
    await t.test('2: cannot transfer more than available inventory', async () => {
      const f = await fixture(100, 60);
      const tr = await transfer(f, 41);
      assert.equal((await request('POST', `/transfers/${tr.id}/dispatch`, {}, 'Operations')).status, 409);
      assert.equal((await db.inventory.findUniqueOrThrow({ where: { id: f.inventory.id } })).physicalQuantity, 100);
      assert.equal((await db.internalTransfer.findUniqueOrThrow({ where: { id: tr.id } })).status, 'REQUESTED');
      assert.equal(await db.inventoryTransaction.count({ where: { referenceId: tr.id } }), 0);
    });
    await t.test('3: destination stock increases only after transfer receipt', async () => {
      const f = await fixture();
      const tr = await transfer(f, 30);
      const destinationStock = async () => (await db.inventory.findFirst({ where: { productId: f.product.id, locationId: f.destination.id } }))?.physicalQuantity ?? 0;
      assert.equal(await destinationStock(), 0);
      assert.equal((await db.inventory.findUniqueOrThrow({ where: { id: f.inventory.id } })).physicalQuantity, 100);
      assert.equal((await request('POST', `/transfers/${tr.id}/receive`, {}, 'Operations')).status, 409);
      assert.equal((await request('POST', `/transfers/${tr.id}/dispatch`, {}, 'Operations')).status, 200);
      assert.equal(await destinationStock(), 0);
      assert.equal((await db.inventory.findUniqueOrThrow({ where: { id: f.inventory.id } })).physicalQuantity, 70);
      assert.equal((await request('POST', `/transfers/${tr.id}/dispatch`, {}, 'Operations')).status, 409);
      assert.equal((await request('POST', `/transfers/${tr.id}/receive`, {}, 'Operations')).status, 200);
      assert.equal(await destinationStock(), 30);
      assert.equal((await db.product.findUniqueOrThrow({ where: { id: f.product.id } })).currentStock, 100);
    });
    await t.test('4: same transfer cannot be received twice, including simultaneous receipts', async () => {
      const f = await fixture();
      const tr = await transfer(f, 20);
      await request('POST', `/transfers/${tr.id}/dispatch`, {}, 'Operations');
      const responses = await Promise.all([request('POST', `/transfers/${tr.id}/receive`, {}, 'Operations'), request('POST', `/transfers/${tr.id}/receive`, {}, 'Operations')]);
      assert.deepEqual(responses.map(r => r.status).sort(), [200, 409]);
      assert.equal((await request('POST', `/transfers/${tr.id}/receive`, {}, 'Operations')).status, 409);
      assert.equal(await db.inventoryTransaction.count({ where: { referenceId: tr.id, type: 'IN' } }), 1);
      assert.equal((await db.inventory.findFirstOrThrow({ where: { productId: f.product.id, locationId: f.destination.id } })).physicalQuantity, 20);
    });
    await t.test('5: unauthorized and unauthenticated users cannot perform restricted operations', async () => {
      assert.equal((await request('POST', '/work-orders', {}, 'Sales')).status, 403);
      assert.equal((await request('POST', '/transfers', {}, 'Sales')).status, 403);
      assert.equal((await request('POST', '/orders', {}, 'Operations')).status, 403);
      assert.equal((await request('GET', '/orders', undefined, 'Accounts')).status, 403);
      assert.equal((await request('GET', '/inventory', undefined, '')).status, 401);
      assert.equal((await request('GET', '/transfers', undefined, 'Warehouse')).status, 200);
    });
    await t.test('assignee lookup exposes only eligible users and safe public fields', async () => {
      const response = await request('GET', '/work-order-assignees', undefined, 'Admin');
      assert.equal(response.status, 200);
      assert.deepEqual(response.body.map((u: { role: string }) => u.role).sort(), ['Admin', 'Operations', 'Warehouse']);
      for (const user of response.body) assert.deepEqual(Object.keys(user).sort(), ['email', 'id', 'role']);
      assert.equal((await request('GET', '/work-order-assignees', undefined, 'Sales')).status, 403);
      assert.equal((await request('GET', '/work-order-assignees', undefined, '')).status, 401);
    });
    await t.test('concurrent reservations of 80 and 50 against 100 cannot both succeed', async () => {
      const f = await fixture();
      const responses = await Promise.all([reserve(f.inventory.id, 80), reserve(f.inventory.id, 50)]);
      assert.deepEqual(responses.map(r => r.status).sort(), [201, 409]);
      const row = await db.inventory.findUniqueOrThrow({ where: { id: f.inventory.id } });
      assert.equal(row.physicalQuantity, 100);
      assert.ok([50, 80].includes(row.reservedQuantity));
      assert.ok(row.reservedQuantity <= row.physicalQuantity);
      assert.equal(await db.customerOrderItem.count({ where: { inventoryId: row.id } }), 1);
    });
    await t.test('failed multi-line orders roll back every reservation and order record', async () => {
      const a = await fixture(); const b = await fixture(10);
      const key = randomUUID();
      const response = await request('POST', '/orders', { idempotencyKey: key, items: [{ inventoryId: a.inventory.id, quantity: 20 }, { inventoryId: b.inventory.id, quantity: 11 }] }, 'Sales');
      assert.equal(response.status, 409);
      assert.equal((await db.inventory.findUniqueOrThrow({ where: { id: a.inventory.id } })).reservedQuantity, 0);
      assert.equal(await db.customerOrder.count({ where: { idempotencyKey: key } }), 0);
    });
    await t.test('duplicate order key is rejected without a second reservation', async () => {
      const f = await fixture(); const key = randomUUID();
      assert.equal((await reserve(f.inventory.id, 20, key)).status, 201);
      assert.equal((await reserve(f.inventory.id, 20, key)).status, 409);
      assert.equal((await db.inventory.findUniqueOrThrow({ where: { id: f.inventory.id } })).reservedQuantity, 20);
    });
    await t.test('work order shortage and valid status progression', async () => {
      const f = await fixture(100, 60);
      const response = await request('POST', '/work-orders', { productId: f.product.id, locationId: f.source.id, requiredQuantity: 70, assignedUserId: users.Operations.id });
      assert.equal(response.status, 201);
      assert.equal(response.body.availableQuantity, 40);
      assert.equal(response.body.shortageQuantity, 30);
      const path = `/work-orders/${response.body.id}/status`;
      assert.equal((await request('PUT', path, { status: 'COMPLETED' }, 'Operations')).status, 409);
      assert.equal((await request('PUT', path, { status: 'IN_PROGRESS' }, 'Warehouse')).status, 403);
      assert.equal((await request('PUT', path, { status: 'IN_PROGRESS' }, 'Operations')).status, 200);
      assert.equal((await request('PUT', path, { status: 'COMPLETED' }, 'Operations')).status, 200);
    });
    await t.test('quantity, missing resource, and same-location validation', async () => {
      const f = await fixture();
      for (const quantity of [0, -1, 1.5, 2147483648]) assert.equal((await reserve(f.inventory.id, quantity)).status, 400);
      assert.equal((await reserve(randomUUID(), 1)).status, 404);
      assert.equal((await request('GET', `/transfers/${randomUUID()}`, undefined, 'Operations')).status, 404);
      assert.equal((await request('POST', '/transfers', { productId: f.product.id, sourceLocationId: f.source.id, destinationLocationId: f.source.id, batch: f.inventory.batch, quantity: 1 }, 'Operations')).status, 400);
    });
    await t.test('database constraints reject invalid quantities even outside API', async () => {
      const f = await fixture();
      await assert.rejects(db.inventory.update({ where: { id: f.inventory.id }, data: { reservedQuantity: 101 } }));
      await assert.rejects(db.inventory.update({ where: { id: f.inventory.id }, data: { physicalQuantity: -1 } }));
      await assert.rejects(db.inventory.update({ where: { id: f.inventory.id }, data: { reservedQuantity: -1 } }));
    });
    await t.test('inventory movement keys prevent duplicate adjustments', async () => {
      const f = await fixture();
      const body = { productId: f.product.id, locationId: f.source.id, batch: f.inventory.batch, quantity: 10, type: 'IN', reason: 'Receipt', idempotencyKey: randomUUID() };
      assert.equal((await request('POST', '/inventory/movements', body, 'Operations')).status, 201);
      assert.equal((await request('POST', '/inventory/movements', body, 'Operations')).status, 409);
      assert.equal((await db.inventory.findUniqueOrThrow({ where: { id: f.inventory.id } })).physicalQuantity, 110);
    });
    await t.test('legacy movements and challans cannot consume reserved stock', async () => {
      const f = await fixture(100, 80);
      assert.equal((await request('POST', '/stock-movements', { productId: f.product.id, quantity: 21, movementType: 'OUT', reason: 'Legacy issue' }, 'Warehouse')).status, 409);
      const customer = await db.customer.create({ data: { customerName: 'CRM customer', mobile: '123', email: 'customer@test.local', businessName: 'Test', customerType: 'Retail', address: 'Ranchi' } });
      const challan = await request('POST', '/challans', { customerId: customer.id, items: [{ productId: f.product.id, quantity: 21 }] }, 'Sales');
      assert.equal(challan.status, 201);
      assert.equal((await request('POST', `/challans/${challan.body.id}/confirm`, {}, 'Sales')).status, 409);
      assert.equal((await db.challan.findUniqueOrThrow({ where: { id: challan.body.id } })).status, 'Draft');
      const body = { productId: f.product.id, quantity: 20, movementType: 'OUT', reason: 'Legacy issue' };
      const headers = { 'Idempotency-Key': randomUUID() };
      assert.equal((await request('POST', '/stock-movements', body, 'Warehouse', headers)).status, 201);
      assert.equal((await request('POST', '/stock-movements', body, 'Warehouse', headers)).status, 409);
      assert.equal((await db.product.findUniqueOrThrow({ where: { id: f.product.id } })).currentStock, 80);
    });
    await t.test('Prisma migration deploy and repeatable seed on an empty native database', async () => {
      const name = `erp_seed_${randomUUID().replaceAll('-', '')}`;
      await nativePool!.query(`CREATE DATABASE "${name}"`);
      const url = new URL(process.env.DATABASE_URL!);
      url.pathname = `/${name}`;
      const seedPool = new Pool({ connectionString: url.toString() });
      const env = { ...process.env, DATABASE_URL: url.toString(), DIRECT_URL: url.toString() };
      const run = promisify(execFile);
      const cwd = join(__dirname, '..');
      try {
        await run(process.execPath, [require.resolve('prisma/build/index.js'), 'migrate', 'deploy'], { cwd, env, windowsHide: true });
        await run(process.execPath, [require.resolve('prisma/build/index.js'), 'migrate', 'status'], { cwd, env, windowsHide: true });
        for (let i = 0; i < 2; i++) await run(process.execPath, ['--import', 'tsx', 'prisma/seed.ts'], { cwd, env, windowsHide: true });
        const { rows } = await seedPool.query('SELECT i."physicalQuantity", i."reservedQuantity", l.name FROM "Inventory" i JOIN "Location" l ON l.id=i."locationId" JOIN "Product" p ON p.id=i."productId" WHERE p.sku=\'WM-001\' ORDER BY l.name');
        assert.deepEqual(rows, [{ physicalQuantity: 80, reservedQuantity: 0, name: 'Kolkata Warehouse' }, { physicalQuantity: 100, reservedQuantity: 0, name: 'Ranchi Warehouse' }]);
        const { rows: accounts } = await seedPool.query('SELECT email, role, "passwordHash" FROM "User" WHERE email IN (\'admin@erp.com\', \'operations@erp.com\', \'sales@erp.com\') ORDER BY email');
        const bcrypt = await import('bcrypt');
        assert.deepEqual(accounts.map(u => u.role), ['Admin', 'Operations', 'Sales']);
        for (const user of accounts) assert.ok(await bcrypt.compare(`${user.role}@123`, user.passwordHash));
        const { rows: stock } = await seedPool.query('SELECT "currentStock" FROM "Product" WHERE sku=\'WM-001\'');
        assert.equal(stock[0].currentStock, 180);
      } catch (error) {
        console.error('Migration/seed verification failed:', error);
        throw error;
      } finally {
        await seedPool.end();
        await nativePool!.query(`DROP DATABASE "${name}"`);
      }
    });
    t.diagnostic('Native PostgreSQL: independent database sessions used for concurrent HTTP requests.');
  } finally {
    if (server) await new Promise<void>((resolve, reject) => server!.close(error => error ? reject(error) : resolve()));
    await prisma?.$disconnect();
    await cleanupDatabase!();
  }
});


