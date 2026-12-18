import { randomUUID } from "node:crypto";
import { mockLoggerProvider } from "@test/mocks";
import { withCache, invalidateCache } from "@shared/util/with-cache";
import { CacheUnavailableError } from "@shared/provider/cache-provider.interface";
import { RedisCacheProvider } from "./redis-cache-provider";

// Only a dedicated loopback instance, never the development cache.
vi.mock("../../config", () => ({
  env: {
    REDIS_HOST: "127.0.0.1",
    REDIS_PORT: Number(process.env["API_TEST_REDIS_PORT"]),
    REDIS_DB: 0,
  },
}));
it.skipIf(!process.env["API_TEST_REDIS_PORT"])(
  "collapses cold reads across 20 accounts and fails closed on lost security counters",
  async () => {
    const cache = new RedisCacheProvider(mockLoggerProvider());
    const prefix = randomUUID();
    const codec = {
      serialize: (value: string) => value,
      deserialize: (raw: unknown) => String(raw),
    };
    const load = vi.fn(async (key: string) => key);
    const keys = Array.from({ length: 20 }, (_, n) => prefix + "-" + n);
    const burst = () =>
      Promise.all(
        Array.from({ length: 2000 }, (_, i) => {
          const key = keys[i % keys.length]!;
          return withCache(cache, key, 30, () => load(key), codec);
        }),
      );
    try {
      await vi.waitFor(() => expect(cache.isAvailable()).toBe(true), {
        timeout: 3000,
      });
      const reads = vi.spyOn(cache, "get");
      const cold = await burst();
      expect(cold.every((value, i) => value === keys[i % keys.length])).toBe(
        true,
      );
      expect(reads).toHaveBeenCalledTimes(keys.length);
      expect(await burst()).toEqual(cold);
      expect(load).toHaveBeenCalledTimes(keys.length);
      await invalidateCache(cache, keys[0]!);
      await burst();
      expect(load).toHaveBeenCalledTimes(keys.length + 1);
      expect(await cache.increment(prefix, 30)).toBe(1);
      await cache.disconnect();
      expect(await burst()).toEqual(cold);
      await expect(cache.increment(prefix, 30)).rejects.toBeInstanceOf(
        CacheUnavailableError,
      );
    } finally {
      await cache.disconnect();
    }
  },
);

it.skipIf(!process.env["API_TEST_REDIS_PORT"])(
  "prevents a delayed replica from restoring an evicted value",
  async () => {
    const left = new RedisCacheProvider(mockLoggerProvider());
    const right = new RedisCacheProvider(mockLoggerProvider());
    const key = randomUUID();
    const codec = { serialize: String, deserialize: String };
    let started!: () => void;
    const entered = new Promise<void>((resolve) => {
      started = resolve;
    });
    let finish!: (value: string) => void;
    const release = new Promise<string>((resolve) => {
      finish = resolve;
    });
    try {
      await vi.waitFor(() =>
        expect(left.isAvailable() && right.isAvailable()).toBe(true),
      );
      const late = withCache(
        left,
        key,
        60,
        () => {
          started();
          return release;
        },
        codec,
      );
      await entered;
      await invalidateCache(right, key);
      await withCache(right, key, 60, async () => "current", codec);
      expect(await left.get(key)).toBe("current");
      finish("old");
      await late;
      expect(await right.get(key)).toBe("current");
      await invalidateCache(right, key);
      expect(await left.get(key)).toBeNull();
    } finally {
      finish("old");
      await Promise.all([left.disconnect(), right.disconnect()]);
    }
  },
);
