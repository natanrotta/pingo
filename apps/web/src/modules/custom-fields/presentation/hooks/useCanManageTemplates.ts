import { useAuth } from "@/modules/auth";

/** An admin whose modules have records to give fields to. The API refuses
 *  anyone else. */
export function useCanManageTemplates(): boolean {
  const seat = useAuth().user?.active;
  return (
    seat?.role === "ADMIN" &&
    (seat.features.includes("CONTACTS") || seat.features.includes("PIPELINE"))
  );
}
