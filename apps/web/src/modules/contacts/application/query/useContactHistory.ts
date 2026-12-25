import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { repositories } from "@/core/di/repositories";
import { queryKeys } from "@/core/query/queryKeys";
import type { ContactHistoryKind } from "@/modules/contacts/domain/entities/Contact";

/** What happened to a contact, the newest first. Read again each time its tab
 *  opens: a deal, a chat and an agent write in it too. */
export function useContactHistory(id: string, kind: ContactHistoryKind | null) {
  return useQuery({
    queryKey: queryKeys.contacts.history(id, kind),
    queryFn: ({ signal }) => repositories.contacts.getHistory(id, kind, signal),
    placeholderData: keepPreviousData,
    staleTime: 0,
  });
}
