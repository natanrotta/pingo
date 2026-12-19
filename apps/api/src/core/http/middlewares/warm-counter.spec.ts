import type { Options } from "express-rate-limit";
import { warmCounter } from "./warm-counter";

it("keeps the stricter auth quota during Redis failure and recovery", async () => {
  const increment = vi
    .fn()
    .mockResolvedValue({ totalHits: 1, resetTime: new Date() });
  const store = warmCounter({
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

it("expires the local quota under a sustained outage without sharing keys", async () => {
  vi.useFakeTimers();
  const counter = warmCounter({
    increment: vi.fn().mockRejectedValue(new Error("offline")),
    decrement: vi.fn(),
    resetKey: vi.fn(),
  })!;
  try {
    counter.init?.({ windowMs: 1000 } as Options);
    const wave = await Promise.all(
      Array.from({ length: 50 }, () => counter.increment("a")),
    );
    expect(Math.max(...wave.map((r) => r.totalHits))).toBe(50);
    expect((await counter.increment("b")).totalHits).toBe(1);
    await vi.advanceTimersByTimeAsync(1001);
    expect((await counter.increment("a")).totalHits).toBe(1);
  } finally {
    await counter.shutdown?.();
    vi.useRealTimers();
  }
});
