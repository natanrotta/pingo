import { useEffect, useState } from "react";

/** Absolute server deadline. Remounts never restart the waiting period. */
export function useRetryBlocked(deadline: number) {
  const [elapsed, setElapsed] = useState(0);
  useEffect(() => {
    if (!deadline) return;
    const remaining = deadline - Date.now();
    if (remaining <= 0) {
      setElapsed(deadline);
      return;
    }
    const timer = setTimeout(() => setElapsed(deadline), remaining);
    return () => clearTimeout(timer);
  }, [deadline]);
  return deadline > 0 && elapsed !== deadline;
}
