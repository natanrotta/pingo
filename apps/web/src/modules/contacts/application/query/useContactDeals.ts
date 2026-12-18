import { useInfiniteQuery } from "@tanstack/react-query";
import { repositories } from "@/core/di/repositories";
import { queryKeys } from "@/core/query/queryKeys";

/**
 * A contact's deals in every origin, for its modal's tab. Read from the
 * pipeline's repository: this tab is the only owner of the key. Read again
 * each time the tab opens, as the board moves them.
 */
export function useContactDeals(contactId: string | null) {
  return useInfiniteQuery({
    queryKey: queryKeys.pipeline.contactDeals(contactId ?? ""),
    initialPageParam: null as string | null,
    queryFn: ({ signal, pageParam }) =>
      pageParam
        ? repositories.pipeline.listContactDeals(
            contactId ?? "",
            signal,
            pageParam,
          )
        : repositories.pipeline.listContactDeals(contactId ?? "", signal),
    getNextPageParam: (page) => page.nextCursor,
    enabled: contactId !== null,
    staleTime: 0,
  });
}
