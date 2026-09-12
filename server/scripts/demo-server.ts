// Disposable local demo: no reads/writes to the configured application database.
import { mkdtemp, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { randomBytes } from 'node:crypto';
import { createServer } from 'node:net';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
async function main() {
  const { default: EmbeddedPostgres } = await import('embedded-postgres');
  const directory = await mkdtemp(join(tmpdir(), 'erp-browser-demo-'));
  const probe = createServer();
  await new Promise<void>(resolve => probe.listen(0, '127.0.0.1', resolve));
  const port = (probe.address() as { port: number }).port;
  await new Promise<void>(resolve => probe.close(() => resolve()));
  const password = randomBytes(24).toString('hex');
  const cluster = new EmbeddedPostgres({ databaseDir: join(directory, 'data'), port, user: 'postgres', password, persistent: true, postgresFlags: ['-h', '127.0.0.1', '-c', 'io_method=sync'], onLog: () => {}, onError: () => {} });
  process.env.DATABASE_URL = `postgresql://postgres:${password}@127.0.0.1:${port}/postgres`;
  process.env.DIRECT_URL = process.env.DATABASE_URL;
  process.env.JWT_SECRET = randomBytes(32).toString('hex');
  process.env.CORS_ORIGIN = 'http://localhost:5174';
  const run = promisify(execFile);
  let server: ReturnType<typeof import('../src/app').app.listen> | undefined;
  let prisma: typeof import('../src/db').prisma | undefined;
  let stopping = false;
  async function stop() {
    if (stopping) return; stopping = true;
    if (server) await new Promise<void>(resolve => server!.close(() => resolve()));
    await prisma?.$disconnect(); await cluster.stop();
    await rm(directory, { recursive: true, force: true });
  }
  process.once('SIGINT', () => { void stop().then(() => process.exit()); });
  process.once('SIGTERM', () => { void stop().then(() => process.exit()); });
  try {
    await cluster.initialise(); await cluster.start();
    await run(process.execPath, [require.resolve('prisma/build/index.js'), 'migrate', 'deploy'], { cwd: join(__dirname, '..'), env: process.env, windowsHide: true });
    await run(process.execPath, ['--import', 'tsx', 'prisma/seed.ts'], { cwd: join(__dirname, '..'), env: process.env, windowsHide: true });
    ({ prisma } = await import('../src/db')); const { app } = await import('../src/app');
    server = app.listen(5001, '127.0.0.1', () => console.log('Isolated seeded demo API ready at http://127.0.0.1:5001. No application database was changed.'));
  } catch (error) { await stop(); throw error; }
}
void main().catch(() => { console.error('Isolated demo startup failed. Check local ports and embedded PostgreSQL availability.'); process.exitCode = 1; });
