import { randomUUID } from "node:crypto";
import type { Options } from "express-rate-limit";
import { warmCounter } from "./warm-counter";
import {
  createRateLimitStore,
  shutdownRateLimitStore,
} from "./rate-limit-store";

vi.mock("../../config", () => ({
  env: {
    REDIS_HOST: "127.0.0.1",
    REDIS_PORT: Number(process.env["API_TEST_REDIS_PORT"]),
    REDIS_DB: 0,
  },
}));
vi.mock("../logger", () => ({ logger: { warn: vi.fn() } }));
it.skipIf(!process.env["API_TEST_REDIS_PORT"])(
  "shares Redis across independent local windows and keeps the stricter count on recovery",
  async () => {
    const prefix = randomUUID();
    const first = createRateLimitStore(prefix)!;
    const second = createRateLimitStore(prefix)!;
    const a = warmCounter(first)!;
    const b = warmCounter(second)!;
    try {
      await Promise.all(
        [a, b].map((s) => s.init?.({ windowMs: 60000 } as Options)),
      );
      expect((await a.increment("one")).totalHits).toBe(1);
      expect((await b.increment("one")).totalHits).toBe(2);
      const outage = vi
        .spyOn(first, "increment")
        .mockRejectedValue(new Error("offline"));
      expect((await a.increment("one")).totalHits).toBe(2);
      expect((await a.increment("one")).totalHits).toBe(3);
      expect((await a.increment("two")).totalHits).toBe(1);
      outage.mockRestore();
      expect((await a.increment("one")).totalHits).toBe(4);
      expect((await b.increment("one")).totalHits).toBe(4);
    } finally {
      await a.shutdown?.();
      await b.shutdown?.();
      await shutdownRateLimitStore();
    }
  },
);
