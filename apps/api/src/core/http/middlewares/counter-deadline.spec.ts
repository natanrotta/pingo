import { counterDeadline } from "./rate-limit-store";
import { warmCounter } from "./warm-counter";
import type { Options } from "express-rate-limit";

it("bounds a stalled script reload and keeps a warm per-process quota", async () => {
  vi.useFakeTimers();
  const shared = {
    increment: vi.fn(() => counterDeadline(new Promise<never>(() => {}))),
    decrement: vi.fn(),
    resetKey: vi.fn(),
  };
  const local = warmCounter(shared)!;
  local.init?.({ windowMs: 60000 } as Options);
  try {
    const rejected = expect(shared.increment()).rejects.toThrow("deadline");
    const requests = Promise.all([local.increment("a"), local.increment("a")]);
    await vi.advanceTimersByTimeAsync(800);
    await rejected;
    expect((await requests).map((r) => r.totalHits)).toEqual([1, 2]);
  } finally {
    await local.shutdown?.();
    vi.useRealTimers();
  }
});
it("cleans up a completed increment deadline", async () => {
  vi.useFakeTimers();
  try {
    await expect(counterDeadline(Promise.resolve(2))).resolves.toBe(2);
    expect(vi.getTimerCount()).toBe(0);
  } finally {
    vi.useRealTimers();
  }
});
