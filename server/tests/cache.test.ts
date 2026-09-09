import test from 'node:test';
import assert from 'node:assert/strict';
import { cachedRead, clearReadCache, peekRead } from '../../client/src/services/cache';

test('reads deduplicate, reuse data, isolate keys, and retry failures', async () => {
  clearReadCache();
  let calls = 0;
  const load = async () => { calls++; return { total: 12 }; };
  const [a, b] = await Promise.all([cachedRead('products:1', load), cachedRead('products:1', load)]);
  assert.equal(calls, 1);
  assert.equal(a, b);
  assert.equal(peekRead('products:1'), a);
  await cachedRead('products:1', load);
  assert.equal(calls, 1);
  await cachedRead('products:2', load);
  assert.equal(calls, 2);
  await assert.rejects(cachedRead('failure', async () => { throw new Error('offline'); }));
  assert.equal(await cachedRead('failure', async () => 'retried'), 'retried');
});

test('invalidating a pending read cannot overwrite newer data', async () => {
  clearReadCache();
  let finish!: (value: string) => void;
  const old = cachedRead('stock', () => new Promise<string>(resolve => { finish = resolve; }));
  await Promise.resolve();
  clearReadCache();
  assert.equal(peekRead('stock'), undefined);
  await cachedRead('stock', async () => 'new');
  finish('old');
  await old;
  assert.equal(peekRead('stock'), 'new');
});

test('entries expire and the cache stays bounded', async () => {
  clearReadCache();
  const originalNow = Date.now;
  try {
    let now = originalNow();
    Date.now = () => now;
    await cachedRead('expires', async () => 1);
    now += 30_001;
    assert.equal(peekRead('expires'), undefined);
    assert.equal(await cachedRead('expires', async () => 2), 2);
    for (let i = 0; i < 100; i++) await cachedRead(String(i), async () => i);
    assert.equal(peekRead('expires'), undefined);
    assert.equal(peekRead('99'), 99);
  } finally { Date.now = originalNow; clearReadCache(); }
});

test('expired data is available synchronously throughout a deduplicated refresh', async () => {
  clearReadCache();
  const originalNow = Date.now;
  try {
    let now = originalNow();
    Date.now = () => now;
    await cachedRead('list', async () => 'previous rows');
    now += 30_001;
    assert.equal(peekRead('list'), undefined);
    assert.equal(peekRead('list', true), 'previous rows');
    let finish!: (value: string) => void;
    let calls = 0;
    const load = () => { calls++; return new Promise<string>(resolve => { finish = resolve; }); };
    const first = cachedRead('list', load);
    const second = cachedRead('list', load);
    await Promise.resolve();
    assert.equal(calls, 1);
    assert.equal(first, second);
    assert.equal(peekRead('list', true), 'previous rows');
    finish('fresh rows');
    await first;
    assert.equal(peekRead('list'), 'fresh rows');
  } finally { Date.now = originalNow; clearReadCache(); }
});

test('failed background refresh preserves stale data and remains retryable', async () => {
  clearReadCache();
  const originalNow = Date.now;
  try {
    const now = originalNow();
    Date.now = () => now;
    await cachedRead('list', async () => 'previous rows');
    Date.now = () => now + 30_001;
    await assert.rejects(cachedRead('list', async () => { throw new Error('offline'); }));
    assert.equal(peekRead('list'), undefined);
    assert.equal(peekRead('list', true), 'previous rows');
    await cachedRead('list', async () => 'retried rows');
    assert.equal(peekRead('list'), 'retried rows');
  } finally { Date.now = originalNow; clearReadCache(); }
});

test('write/session invalidation removes stale entries for every related resource', async () => {
  clearReadCache();
  const resources = ['customers', 'products', 'stock-movements', 'challans', 'dashboard'];
  for (const resource of resources) await cachedRead(resource, async () => resource);
  clearReadCache();
  for (const resource of resources) assert.equal(peekRead(resource, true), undefined);
});
