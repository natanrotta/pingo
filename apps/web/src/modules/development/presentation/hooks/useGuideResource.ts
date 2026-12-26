import { useEffect, useState } from "react";

export async function loadUsage() {
  return (await import("virtual:pingo-guide-usage")).default;
}

export function useGuideResource<T>(load: () => Promise<T>) {
  const [data, setData] = useState<T>();
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    setFailed(false);
    load().then(
      (value) => {
        if (active) setData(value);
      },
      () => {
        if (active) setFailed(true);
      },
    );
    return () => {
      active = false;
    };
  }, [load, attempt]);
  return { data, failed, retry: () => setAttempt((n) => n + 1) };
}
