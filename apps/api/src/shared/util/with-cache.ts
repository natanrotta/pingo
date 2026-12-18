import type { ICacheProvider } from "@shared/provider/cache-provider.interface";

/**
 * Codec between a domain entity and its JSON-safe cache representation. The
 * entity carries `Date`s and (via getters) private props; the cached form is a
 * plain object with ISO-string dates. `deserialize` receives the already
 * JSON-parsed object (the cache provider parses on `get`).
 */
export interface CacheCodec<T> {
  /** Return a JSON-serializable plain object (ISO-string dates). `withCache`
   *  calls `JSON.stringify` on the result before writing the raw string to the
   *  store — do NOT stringify here. */
  serialize(value: T): unknown;
  /** Rehydrate the entity from the already-JSON-parsed cache value (the cache
   *  provider parses on `get`). */
  deserialize(raw: unknown): T;
}

// Sequence SET and DEL per key in this process. A loader can run for an
// arbitrary time, so eviction only waits on writes already sent to the store.
const writes = new WeakMap<ICacheProvider, Map<string, Promise<void>>>();

async function mutate(
  cache: ICacheProvider,
  key: string,
  write: () => Promise<void>,
) {
  let pending = writes.get(cache);
  if (!pending) {
    pending = new Map();
    writes.set(cache, pending);
  }
  const previous = pending.get(key) ?? Promise.resolve();
  const operation = previous.then(write).catch(() => undefined);
  pending.set(key, operation);
  await operation;
  if (pending.get(key) === operation) pending.delete(key);
}

const loads = new WeakMap<ICacheProvider, Map<string, Promise<unknown>>>();

/**
 * Read-aside cache helper. Tries the cache first; on a miss (or any cache
 * error) it runs `loader` against the source of truth and back-fills the cache.
 *
 * PURE OPTIMIZATION — fail-open by construction: every cache interaction is
 * guarded, so an unreachable/throwing/corrupt cache silently degrades to a
 * direct `loader()` call. It never turns a cache problem into a request error.
 *
 * Only non-null results are cached: caching "not found" would let a later
 * create be masked by a stale negative entry.
 */
export async function withCache<T>(
  cache: ICacheProvider,
  key: string,
  ttlSeconds: number,
  loader: () => Promise<T | null>,
  codec: CacheCodec<T>,
): Promise<T | null> {
  let pending = loads.get(cache);
  if (!pending) {
    pending = new Map();
    loads.set(cache, pending);
  }
  const existing = pending.get(key);
  if (existing) return existing as Promise<T | null>;
  const entries = pending;
  const result = Promise.resolve().then(async () => {
    const writing = writes.get(cache)?.get(key);
    if (writing) await writing;
    let raw: unknown = null;
    try {
      raw = await cache.get<unknown>(key);
    } catch {
      raw = null; // fail-open: treat a cache error as a miss
    }

    if (raw !== null && raw !== undefined) {
      try {
        return codec.deserialize(raw);
      } catch {
        // Corrupt/shape-drifted entry — treat as a miss and reload below.
      }
    }

    const publish = cache.reserveFill
      ? await cache.reserveFill(key).catch(() => null)
      : (value: string, ttl: number) => cache.set(key, value, ttl);
    const loaded = await loader();
    // An eviction that happened during the read must not be undone.
    if (publish && loaded != null && entries.get(key) === result) {
      await mutate(cache, key, () =>
        publish(JSON.stringify(codec.serialize(loaded)), ttlSeconds),
      );
    }
    return loaded;
  });
  entries.set(key, result);
  try {
    return await result;
  } finally {
    if (entries.get(key) === result) entries.delete(key);
  }
}

/**
 * Best-effort cache eviction after a successful write to the source of truth.
 * Fail-open: if the delete can't reach the store, the entry's TTL still expires
 * it — a stale read for at most the TTL window, never a request failure.
 */
export async function invalidateCache(
  cache: ICacheProvider,
  key: string,
): Promise<void> {
  loads.get(cache)?.delete(key);
  await mutate(cache, key, () => cache.delete(key));
}
