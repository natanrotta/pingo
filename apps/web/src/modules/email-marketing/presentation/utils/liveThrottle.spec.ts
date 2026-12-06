import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createKeyedThrottle } from "./liveThrottle";

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe("createKeyedThrottle", () => {
  it("runs at once, then once more at the end of the window for a burst", () => {
    const run = vi.fn();
    const throttle = createKeyedThrottle(2000, run);
    throttle.call("list");
    throttle.call("list");
    throttle.call("list");
    expect(run).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(2000);
    expect(run).toHaveBeenCalledTimes(2);
    vi.advanceTimersByTime(2000);
    expect(run).toHaveBeenCalledTimes(2);
  });

  it("keeps each key apart", () => {
    const run = vi.fn();
    const throttle = createKeyedThrottle(2000, run);
    throttle.call("a");
    throttle.call("b");
    expect(run.mock.calls).toEqual([["a"], ["b"]]);
  });

  it("drops what waits when canceled", () => {
    const run = vi.fn();
    const throttle = createKeyedThrottle(2000, run);
    throttle.call("a");
    throttle.call("a");
    throttle.cancel();
    vi.advanceTimersByTime(5000);
    expect(run).toHaveBeenCalledTimes(1);
  });
});
