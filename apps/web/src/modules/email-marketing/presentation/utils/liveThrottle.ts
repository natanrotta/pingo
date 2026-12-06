/**
 * Runs `run(key)` at most once per `ms` for each key: the first call runs at
 * once, and any further calls inside the window run once more at its end, so
 * the last change is never lost.
 */
export function createKeyedThrottle(ms: number, run: (key: string) => void) {
  const windows = new Map<string, { timer: ReturnType<typeof setTimeout>; again: boolean }>();

  const open = (key: string) => {
    const timer = setTimeout(() => {
      const window = windows.get(key);
      windows.delete(key);
      if (window?.again) {
        run(key);
        open(key);
      }
    }, ms);
    windows.set(key, { timer, again: false });
  };

  return {
    call(key: string) {
      const window = windows.get(key);
      if (window) {
        window.again = true;
        return;
      }
      run(key);
      open(key);
    },
    /** Drops what waits (the screen is gone). */
    cancel() {
      for (const { timer } of windows.values()) clearTimeout(timer);
      windows.clear();
    },
  };
}
