import { MemoryStore, type Store } from "express-rate-limit";

// For limiters that count all requests. Keep a warm local window so losing the shared
// store midway through a burst does not give this process a fresh quota.
export function warmCounter(shared: Store | undefined): Store | undefined {
  if (!shared) return undefined;
  const local = new MemoryStore();
  return {
    prefix: shared.prefix,
    init(options) {
      local.init(options);
      return shared.init?.(options);
    },
    async increment(key) {
      const fallback = await local.increment(key);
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
