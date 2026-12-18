import { clearSessionScopedStorage } from "@/shared/utils/sessionStorageCleanup";

const changeKey = "pingo:account-change";

// The marker carries no user, account, token or feature data.
export function publishSessionChange() {
  try {
    localStorage.setItem(changeKey, crypto.randomUUID());
  } catch {
    // A blocked storage area must not prevent local logout or navigation.
    if (typeof window.BroadcastChannel === "function") {
      const channel = new window.BroadcastChannel(changeKey);
      channel.postMessage("changed");
      channel.close();
    }
  }
}

export function observeSessionChange(reset: () => void) {
  const receive = () => {
    clearSessionScopedStorage();
    reset();
  };
  const changed = (event: StorageEvent) => {
    if (event.key === changeKey) receive();
  };
  const channel =
    typeof window.BroadcastChannel === "function"
      ? new window.BroadcastChannel(changeKey)
      : undefined;
  channel?.addEventListener("message", receive);
  window.addEventListener("storage", changed);
  return () => {
    window.removeEventListener("storage", changed);
    channel?.close();
  };
}
