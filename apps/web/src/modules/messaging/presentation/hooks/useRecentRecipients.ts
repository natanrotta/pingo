import { useCallback, useState } from "react";
import { compactPhone, unformatPhone } from "@/shared/utils/phone";

/** How many recent recipients we keep around as suggestions. */
const MAX_RECENTS = 5;

/** Numbers are suggestions for the open form only. Never persist them. */
export function useRecentRecipients() {
  const [recents, setRecents] = useState<string[]>([]);

  const addRecipient = useCallback((value: string) => {
    const digits = compactPhone(value);
    if (!digits) return;
    setRecents((prev) => {
      const next = [digits, ...prev.filter((d) => unformatPhone(d) !== unformatPhone(digits))].slice(0, MAX_RECENTS);
      return next;
    });
  }, []);

  const removeRecipient = useCallback((value: string) => {
    const digits = compactPhone(value);
    setRecents((prev) => {
      const next = prev.filter((d) => unformatPhone(d) !== unformatPhone(digits));
      return next;
    });
  }, []);

  return { recents, addRecipient, removeRecipient };
}
