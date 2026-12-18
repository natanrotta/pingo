import type { Options } from "express-rate-limit";
import { authCounter } from "./auth-counter";

it("keeps the stricter auth quota during Redis failure and recovery", async () => {
  const increment = vi
    .fn()
    .mockResolvedValue({ totalHits: 1, resetTime: new Date() });
  const store = authCounter({
    increment,
    decrement: vi.fn(),
    resetKey: vi.fn(),
  })!;
  store.init?.({ windowMs: 60_000 } as Options);
  try {
    expect((await store.increment("a")).totalHits).toBe(1);
    increment.mockRejectedValueOnce(new Error("offline"));
    expect((await store.increment("a")).totalHits).toBe(2);
    expect((await store.increment("a")).totalHits).toBe(3);
    expect((await store.increment("b")).totalHits).toBe(1);
    increment.mockResolvedValueOnce({ totalHits: 12, resetTime: new Date() });
    expect((await store.increment("a")).totalHits).toBe(12);
    await store.resetKey("a");
    expect((await store.increment("a")).totalHits).toBe(1);
  } finally {
    await store.shutdown?.();
  }
});
