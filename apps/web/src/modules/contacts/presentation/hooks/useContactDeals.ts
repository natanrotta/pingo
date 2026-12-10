import { useQuery } from "@tanstack/react-query";
import { repositories } from "@/core/di/repositories";
import { queryKeys } from "@/core/query/queryKeys";

/**
 * A contact's deals in every origin, for its modal's tab. Read from the
 * pipeline's repository: this tab is the only owner of the key. Read again
 * each time the tab opens, as the board moves them.
 */
export function useContactDeals(contactId: string | null) {
  return useQuery({
    queryKey: queryKeys.pipeline.contactDeals(contactId ?? ""),
    queryFn: ({ signal }) =>
      repositories.pipeline.listContactDeals(contactId ?? "", signal),
    enabled: contactId !== null,
    staleTime: 0,
  });
}
