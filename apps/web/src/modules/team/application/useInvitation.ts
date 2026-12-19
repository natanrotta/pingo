import { useEffect, useState } from "react";
import { repositories } from "@/core/di/repositories";
import { dismissInvitation } from "./invitation";
export function useInvitation(
  token: string,
  userId: string | undefined,
  select: (accountId: string) => Promise<void>,
) {
  const [info, setInfo] = useState<Awaited<ReturnType<typeof team.preview>>>();
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);
  const { team } = repositories;

  useEffect(() => {
    const controller = new AbortController();
    setError(false);
    setInfo(undefined);
    const { signal } = controller;
    // Skip the abandoned mount during StrictMode's setup/cleanup cycle.
    queueMicrotask(async () => {
      if (signal.aborted || !userId) return;
      try {
        const data = await team.preview(token, signal);
        if (!signal.aborted) setInfo(data);
      } catch {
        if (!signal.aborted) setError(true);
      }
    });
    return () => controller.abort();
  }, [token, userId, team]);
  async function accept() {
    setBusy(true);
    try {
      const { accountId } = await team.accept(token);
      dismissInvitation();
      await select(accountId);
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }
  return { info, error, busy, accept };
}
