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
    let current = true;
    setError(false);
    setInfo(undefined);
    team
      .preview(token)
      .then((data) => {
        if (current) setInfo(data);
      })
      .catch(() => {
        if (current) setError(true);
      });
    return () => {
      current = false;
    };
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
