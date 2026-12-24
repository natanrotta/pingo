import { useAuth } from "@/modules/auth";

/** Whoever has records to give fields to. The API refuses anyone else. */
export function useCanManageTemplates(): boolean {
  const seat = useAuth().user?.active;
  return (
    seat !== undefined &&
    seat !== null &&
    (seat.features.includes("CONTACTS") || seat.features.includes("PIPELINE"))
  );
}
