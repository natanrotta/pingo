import { publishSessionChange } from "@/core/http/sessionBoundary";
import { useState } from "react";
import { type PlatformFeature } from "@pingo/shared-types";
import { repositories } from "@/core/di/repositories";
import { useNotify } from "@/shared/hooks/useNotify";
const { platform } = repositories;
type Preview = Awaited<ReturnType<typeof platform.preview>>;
export function useModules() {
  const [id, setId] = useState("");
  const [account, setAccount] = useState<Preview>();
  const [keys, setKeys] = useState<PlatformFeature[]>([]);
  const [review, setReview] = useState<Preview>();
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const { showError } = useNotify();
  async function run(task: () => Promise<void>) {
    setBusy(true);
    try {
      await task();
    } catch (error) {
      setReview(undefined);
      showError(error);
    } finally {
      setBusy(false);
    }
  }
  function reset() {
    setReview(undefined);
    setConfirmed(false);
  }
  async function preview(changed: string) {
    if (!account) return;
    const result = await platform.preview(account.accountId, keys);
    if (account.version !== result.version) {
      setAccount(undefined);
      throw new Error(changed);
    }
    setReview(result);
  }
  async function load() {
    reset();
    setAccount(undefined);
    const preview = await platform.preview(id.trim());
    setKeys(preview.selected);
    setAccount(preview);
  }
  async function save() {
    if (!review) return;
    await platform.commit(review, confirmed);
    publishSessionChange();
    window.location.reload();
  }
  return {
    id,
    setId,
    account,
    setAccount,
    keys,
    setKeys,
    review,
    confirmed,
    setConfirmed,
    busy,
    run,
    reset,
    preview,
    load,
    save,
  };
}
