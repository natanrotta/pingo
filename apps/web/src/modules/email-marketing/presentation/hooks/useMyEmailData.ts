import { useMemo } from "react";
import type { EmailVariableContact } from "@pingo/shared-types";
import { useAuth } from "@/modules/auth";

/** The signed-in member as a contact: whose data a test send carries, and a
 *  preview with nobody chosen. */
export function useMyEmailData(): EmailVariableContact {
  const { user } = useAuth();
  const name = user?.name ?? null;
  const email = user?.email ?? null;
  return useMemo(() => ({ name, email, phone: null }), [name, email]);
}
