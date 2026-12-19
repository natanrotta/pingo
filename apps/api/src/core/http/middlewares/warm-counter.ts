import { MemoryStore, type Store } from "express-rate-limit";

// For limiters that count all requests. Keep a warm local window so losing the shared
// store midway through a burst does not give this process a fresh quota.
export function warmCounter(shared: Store | undefined): Store | undefined {
  if (!shared) return undefined;
  const local = new MemoryStore();
  // MemoryStore returns the same mutable record to simultaneous callers.
  // Serialize just the local snapshot, never the network round trip.
  const pending = new Map<string, Promise<void>>();
  async function snapshot(key: string) {
    const previous = pending.get(key);
    let release!: () => void;
    const current = new Promise<void>((resolve) => {
      release = resolve;
    });
    pending.set(key, current);
    try {
      if (previous) await previous;
      const { totalHits, resetTime } = await local.increment(key);
      return { totalHits, resetTime: resetTime && new Date(resetTime) };
    } finally {
      release();
      if (pending.get(key) === current) pending.delete(key);
    }
  }
  return {
    prefix: shared.prefix,
    init(options) {
      local.init(options);
      return shared.init?.(options);
    },
    async increment(key) {
      const fallback = await snapshot(key);
      try {
        const result = await shared.increment(key);
        return result.totalHits >= fallback.totalHits ? result : fallback;
      } catch {
        return fallback;
      }
    },
    async decrement(key) {
      await local.decrement(key);
      await shared.decrement(key);
    },
    async resetKey(key) {
      await local.resetKey(key);
      await shared.resetKey(key);
    },
    async shutdown() {
      local.shutdown();
      await shared.shutdown?.();
    },
  };
}
