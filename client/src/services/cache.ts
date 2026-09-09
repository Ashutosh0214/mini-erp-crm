// Short-lived, bounded, session-local cache; pending reads are shared in StrictMode.
const TTL = 30_000;
const MAX_ENTRIES = 100;
const entries = new Map<string, { value?: unknown; expires: number; pending?: Promise<unknown> }>();
export function clearReadCache() { entries.clear(); }
export function peekRead<T>(key: string, allowStale = false): T | undefined {
  const entry = entries.get(key);
  return entry && (allowStale || entry.expires > Date.now()) ? entry.value as T : undefined;
}
export function cachedRead<T>(key: string, load: () => Promise<T>): Promise<T> {
  const existing = entries.get(key);
  if (existing?.pending) return existing.pending as Promise<T>;
  if (existing && existing.expires > Date.now()) return Promise.resolve(existing.value as T);
  const entry: { value?: T; expires: number; pending?: Promise<T> } = { value: existing?.value as T | undefined, expires: 0 };
  entries.delete(key);
  if (entries.size >= MAX_ENTRIES) entries.delete(entries.keys().next().value!);
  entries.set(key, entry);
  entry.pending = Promise.resolve().then(load).then(value => {
    // A response started before invalidation cannot repopulate the cache.
    if (entries.get(key) === entry) { entry.value = value; entry.expires = Date.now() + TTL; entry.pending = undefined; }
    return value;
  }, error => {
    if (entries.get(key) === entry) {
      if (entry.value === undefined) entries.delete(key);
      else entry.pending = undefined; // Keep stale data visible, but allow the next read to retry.
    }
    throw error;
  });
  return entry.pending;
}
