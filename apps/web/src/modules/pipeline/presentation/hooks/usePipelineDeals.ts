import {
  keepPreviousData,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { DEAL_PAGE_SIZE } from "@pingo/shared-types";
import { repositories } from "@/core/di/repositories";
import { queryKeys } from "@/core/query/queryKeys";
import { useErrorHandler } from "@/core/query/useErrorHandler";
import type {
  CreateDealInput,
  DealCard,
  DealFilter,
  DealSort,
  UpdateDealStatusInput,
} from "@/modules/pipeline/domain/entities/Pipeline";

/** How many deals match the filter, per stage and per status. */
export function usePipelineBoard(pipelineId: string, filter: DealFilter) {
  return useQuery({
    queryKey: queryKeys.pipeline.board(pipelineId, filter),
    queryFn: ({ signal }) => repositories.pipeline.getBoard(pipelineId, filter, signal),
    placeholderData: keepPreviousData,
  });
}

/** One column, a page at a time. */
export function useDealColumn(
  pipelineId: string,
  stageId: string,
  filter: DealFilter,
  sort: DealSort,
) {
  return useInfiniteQuery({
    queryKey: queryKeys.pipeline.column(pipelineId, stageId, filter, sort),
    queryFn: ({ pageParam, signal }) =>
      repositories.pipeline.listDeals(
        pipelineId,
        {
          ...filter,
          stageId,
          sort,
          limit: DEAL_PAGE_SIZE,
          ...(pageParam ? { cursor: pageParam } : {}),
        },
        signal,
      ),
    initialPageParam: null as string | null,
    getNextPageParam: (page) => page.nextCursor,
    // Typing or changing a filter keeps the cards on screen until the answer.
    placeholderData: keepPreviousData,
  });
}

/** One deal of the origin, for the drawer; none read with no id. */
export function useDeal(pipelineId: string, id: string | null) {
  return useQuery({
    queryKey: queryKeys.pipeline.deal(pipelineId, id ?? ""),
    queryFn: ({ signal }) => repositories.pipeline.getDeal(id ?? "", signal),
    enabled: id !== null,
    retry: false,
  });
}

export function useLostReasons(enabled: boolean) {
  return useQuery({
    queryKey: queryKeys.pipeline.lostReasons(),
    queryFn: ({ signal }) => repositories.pipeline.listLostReasons(signal),
    enabled,
    staleTime: 60_000,
  });
}

/** After a deal changes: the origin's columns and counts, the counts of the
 *  selector and the stage editor, and the deal itself when known. */
function useRefreshDeals() {
  const queryClient = useQueryClient();
  return (pipelineId: string, deal?: DealCard) => {
    if (deal) queryClient.setQueryData(queryKeys.pipeline.deal(pipelineId, deal.id), deal);
    return Promise.all([
      queryClient.invalidateQueries({ queryKey: queryKeys.pipeline.deals(pipelineId) }),
      queryClient.invalidateQueries({ queryKey: queryKeys.pipeline.groups() }),
      queryClient.invalidateQueries({ queryKey: queryKeys.pipeline.detail(pipelineId) }),
    ]);
  };
}

/** No `onError`: the modal shows it. */
export function useCreateDeal(pipelineId: string) {
  const refresh = useRefreshDeals();
  return useMutation({
    mutationFn: (input: CreateDealInput) =>
      repositories.pipeline.createDeal(pipelineId, input),
    onSuccess: (deal) => refresh(pipelineId, deal),
  });
}

export function useUpdateDealStatus(pipelineId: string) {
  const refresh = useRefreshDeals();
  const queryClient = useQueryClient();
  const { handleError } = useErrorHandler();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: UpdateDealStatusInput }) =>
      repositories.pipeline.updateDealStatus(id, input),
    onSuccess: (deal) =>
      Promise.all([
        refresh(pipelineId, deal),
        queryClient.invalidateQueries({ queryKey: queryKeys.pipeline.lostReasons() }),
      ]),
    onError: (error) => handleError(error),
  });
}

/** One write at a time, each with the whole list: two quick changes never
 *  answer out of order, and the last one wins. */
export function useSetDealTags(pipelineId: string) {
  const refresh = useRefreshDeals();
  const { handleError } = useErrorHandler();
  return useMutation({
    scope: { id: "pipeline-deal-tags" },
    mutationFn: ({ id, tagIds }: { id: string; tagIds: string[] }) =>
      repositories.pipeline.setDealTags(id, tagIds),
    onSuccess: (deal) => refresh(pipelineId, deal),
    onError: (error) => handleError(error),
  });
}

/** Read again on a failure too: the deal may be gone already. */
export function useDeleteDeal(pipelineId: string) {
  const refresh = useRefreshDeals();
  const queryClient = useQueryClient();
  const { handleError } = useErrorHandler();
  return useMutation({
    mutationFn: (id: string) => repositories.pipeline.deleteDeal(id),
    onSuccess: (_, id) =>
      queryClient.removeQueries({ queryKey: queryKeys.pipeline.deal(pipelineId, id) }),
    onSettled: () => refresh(pipelineId),
    onError: (error) => handleError(error),
  });
}
