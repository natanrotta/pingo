import { useBulkMutation } from "@/shared/hooks/useBulkMutation";
import {
  type InfiniteData,
  keepPreviousData,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { useEffect, useRef } from "react";
import {
  type BulkDealActionDTO,
  DEAL_PAGE_SIZE,
  PICKER_PAGE_SIZE,
} from "@pingo/shared-types";
import { repositories } from "@/core/di/repositories";
import { queryKeys } from "@/core/query/queryKeys";
import { useErrorHandler } from "@/core/query/useErrorHandler";
import { useLiveEvents } from "@/shared/hooks/useLiveEvents";
import { refreshRefusedTemplates } from "@/modules/custom-fields";
import type {
  CreateDealInput,
  DealAssigneeTarget,
  DealCard,
  DealFilter,
  DealPage,
  DealSort,
  ImportDealsInput,
  PipelineBoard,
  UpdateDealInput,
  UpdateDealStatusInput,
} from "@/modules/pipeline/domain/entities/Pipeline";
import {
  type DropPlace,
  withCardMoved,
} from "@/modules/pipeline/application/query/dealMove";

/** How many deals match the filter, per stage and per status. */
export function usePipelineBoard(pipelineId: string, filter: DealFilter) {
  return useQuery({
    queryKey: queryKeys.pipeline.board(pipelineId, filter),
    queryFn: ({ signal }) =>
      repositories.pipeline.getBoard(pipelineId, filter, signal),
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

/** One deal of the origin, for its modal; none read with no id. */
export function useDeal(pipelineId: string, id: string | null) {
  return useQuery({
    queryKey: queryKeys.pipeline.deal(pipelineId, id ?? ""),
    queryFn: ({ signal }) => repositories.pipeline.getDeal(id ?? "", signal),
    enabled: id !== null,
    retry: false,
  });
}

/** The account's lost reasons a picker lists, by label, searched on the
 *  server, 20 at a time. */
export function useLostReasonPage(search: string, enabled = true) {
  return useInfiniteQuery({
    queryKey: queryKeys.pipeline.lostReasonPage(search),
    queryFn: ({ pageParam, signal }) =>
      repositories.pipeline.listLostReasons(
        {
          ...(search ? { search } : {}),
          ...(pageParam ? { cursor: pageParam } : {}),
          limit: PICKER_PAGE_SIZE,
        },
        signal,
      ),
    initialPageParam: null as string | null,
    getNextPageParam: (page) => page.nextCursor,
    enabled,
    placeholderData: keepPreviousData,
  });
}

/** A new lost reason, picked at once; every list of them is read again. */
export function useCreateLostReason() {
  const queryClient = useQueryClient();
  const { handleError } = useErrorHandler();
  return useMutation({
    mutationFn: (label: string) =>
      repositories.pipeline.createLostReason(label),
    onSuccess: () =>
      queryClient.invalidateQueries({
        queryKey: queryKeys.pipeline.lostReasons(),
      }),
    onError: (error) => handleError(error),
  });
}

/** After a deal changes: the origin's columns and counts, the counts of the
 *  selector and the stage editor, and the deal itself when known. */
function useRefreshDeals() {
  const queryClient = useQueryClient();
  return (pipelineId: string, deal?: DealCard) => {
    if (deal)
      queryClient.setQueryData(
        queryKeys.pipeline.deal(pipelineId, deal.id),
        deal,
      );
    return Promise.all([
      queryClient.invalidateQueries({
        queryKey: queryKeys.pipeline.deals(pipelineId),
      }),
      queryClient.invalidateQueries({ queryKey: queryKeys.pipeline.groups() }),
      queryClient.invalidateQueries({
        queryKey: queryKeys.pipeline.detail(pipelineId),
      }),
    ]);
  };
}

/** The modal shows a refusal. */
export function useCreateDeal(pipelineId: string) {
  const refresh = useRefreshDeals();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateDealInput) =>
      repositories.pipeline.createDeal(pipelineId, input),
    onError: (error) => refreshRefusedTemplates(queryClient, error),
    onSuccess: (deal) => refresh(pipelineId, deal),
  });
}

/** No `onError`: the modal shows it. */
export function useImportDeals(pipelineId: string) {
  const client = useQueryClient();
  return useMutation({
    retry: false,
    mutationFn: (input: ImportDealsInput) =>
      repositories.pipeline.importDeals(pipelineId, input),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: queryKeys.bulkOperations });
    },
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
        queryClient.invalidateQueries({
          queryKey: queryKeys.pipeline.lostReasons(),
        }),
      ]),
    onError: (error) => handleError(error),
  });
}

export interface DealMove {
  deal: DealCard;
  toStageId: string;
  place: DropPlace;
}

type ColumnData = InfiniteData<DealPage, string | null>;

const MOVE_SCOPE = "pipeline-deal-move";

/**
 * A card dropped on the board: it moves on screen at once (the columns, the
 * counts of the filter shown and the open deal), the server places it, and a
 * failure puts back what the move changed. One move at a time, in the order
 * they were made; the board is read again once the last one is answered.
 */
export function useMoveDeal(
  pipelineId: string,
  filter: DealFilter,
  sort: DealSort,
) {
  const refresh = useRefreshDeals();
  const queryClient = useQueryClient();
  const { handleError } = useErrorHandler();
  return useMutation({
    scope: { id: MOVE_SCOPE },
    mutationFn: ({ deal, toStageId, place }: DealMove) =>
      repositories.pipeline.moveDeal(deal.id, {
        stageId: toStageId,
        ...(place.beforeId ? { beforeId: place.beforeId } : {}),
        ...(place.afterId ? { afterId: place.afterId } : {}),
      }),
    onMutate: async ({ deal, toStageId, place }) => {
      const from = queryKeys.pipeline.column(
        pipelineId,
        deal.stageId,
        filter,
        sort,
      );
      const to = queryKeys.pipeline.column(pipelineId, toStageId, filter, sort);
      const board = queryKeys.pipeline.board(pipelineId, filter);
      const open = queryKeys.pipeline.deal(pipelineId, deal.id);
      const touched = [from, to, board, open];
      await Promise.all(
        touched.map((queryKey) => queryClient.cancelQueries({ queryKey })),
      );
      const snapshot = touched.map(
        (key) => [key, queryClient.getQueryData(key)] as const,
      );

      const changesStage = deal.stageId !== toStageId;
      // Only a closed deal sits in Concluído, and leaving it opens the deal.
      const reopens = changesStage && deal.status !== "OPEN";
      const moved: DealCard = reopens
        ? {
            ...deal,
            stageId: toStageId,
            status: "OPEN",
            lostReason: null,
            closedAt: null,
          }
        : { ...deal, stageId: toStageId };
      if (changesStage) {
        queryClient.setQueryData<ColumnData>(from, (data) =>
          data ? withCardMoved(data, deal, null) : data,
        );
        queryClient.setQueryData<PipelineBoard>(
          board,
          (counts) =>
            counts && {
              ...counts,
              stages: counts.stages.map((item) => ({
                ...item,
                count:
                  item.count +
                  (item.stageId === toStageId
                    ? 1
                    : item.stageId === deal.stageId
                      ? -1
                      : 0),
              })),
              ...(reopens
                ? {
                    open: counts.open + 1,
                    won: counts.won - (deal.status === "WON" ? 1 : 0),
                    lost: counts.lost - (deal.status === "LOST" ? 1 : 0),
                  }
                : {}),
            },
        );
      }
      queryClient.setQueryData<ColumnData>(to, (data) =>
        data ? withCardMoved(data, moved, place.index) : data,
      );
      queryClient.setQueryData<DealCard>(open, (current) =>
        current ? { ...current, ...moved } : current,
      );
      return { snapshot };
    },
    onError: (error, _move, context) => {
      for (const [key, data] of context?.snapshot ?? [])
        queryClient.setQueryData(key, data);
      handleError(error);
    },
    onSettled: (deal) => {
      // A move still waiting has its card on screen already: reading the
      // board now would show it back where it was until its answer.
      const pending = queryClient.isMutating({
        predicate: (mutation) => mutation.options.scope?.id === MOVE_SCOPE,
      });
      if (pending <= 1) void refresh(pipelineId, deal);
    },
  });
}

/** How long the board waits for the deals' notices to stop before it reads
 *  again: an import or a drag elsewhere is one read. */
export const LIVE_DEALS_DEBOUNCE_MS = 300;

/**
 * The open origin follows what other tabs and people do to its deals
 * (`deal.updated`): its columns, counts and open deal are read again once
 * the notices stop for `LIVE_DEALS_DEBOUNCE_MS`. A notice of its own drag is
 * an echo: while a move of this tab waits, the card is already where it goes
 * and the move reads the board when it ends. Another origin's notice only
 * changes the selector's counts.
 */
export function usePipelineLive(pipelineId: string) {
  const queryClient = useQueryClient();
  const refresh = useRefreshDeals();
  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>());

  useEffect(() => {
    const pending = timers.current;
    return () => {
      for (const timer of pending.values()) clearTimeout(timer);
      pending.clear();
    };
  }, []);

  const later = (key: string, run: () => void) => {
    clearTimeout(timers.current.get(key));
    timers.current.set(
      key,
      setTimeout(() => {
        timers.current.delete(key);
        run();
      }, LIVE_DEALS_DEBOUNCE_MS),
    );
  };
  const readBoard = () =>
    later("board", () => {
      const moving = queryClient.isMutating({
        predicate: (mutation) => mutation.options.scope?.id === MOVE_SCOPE,
      });
      if (moving === 0) void refresh(pipelineId);
    });

  useLiveEvents({
    onEvent: (event) => {
      if (event.type !== "deal.updated") return;
      if (event.pipelineId === pipelineId) readBoard();
      else
        later("groups", () => {
          void queryClient.invalidateQueries({
            queryKey: queryKeys.pipeline.groups(),
          });
        });
    },
    onResync: readBoard,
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

/** The deal's value, saved from the deal modal. */
export function useUpdateDeal(pipelineId: string) {
  const refresh = useRefreshDeals();
  const { handleError } = useErrorHandler();
  return useMutation({
    scope: { id: "pipeline-deal-fields" },
    mutationFn: ({ id, input }: { id: string; input: UpdateDealInput }) =>
      repositories.pipeline.updateDeal(id, input),
    onSuccess: (deal) => refresh(pipelineId, deal),
    onError: (error) => handleError(error),
  });
}

/**
 * Hands a deal over, from its modal. The open deal says who it is with as
 * soon as the API answers; the columns, the counts (the board may be filtered
 * by assignee) and the deal's history are read again, also on a failure: it
 * may have changed hands elsewhere. The agents' counts are read again too.
 */
export function useSetDealAssignee(pipelineId: string) {
  const refresh = useRefreshDeals();
  const queryClient = useQueryClient();
  const { handleError } = useErrorHandler();
  return useMutation({
    scope: { id: "pipeline-deal-assignee" },
    mutationFn: ({
      id,
      assignee,
    }: {
      id: string;
      assignee: DealAssigneeTarget;
    }) => repositories.pipeline.setDealAssignee(id, assignee),
    onSuccess: (assignee, { id }) => {
      queryClient.setQueryData<DealCard>(
        queryKeys.pipeline.deal(pipelineId, id),
        (deal) => deal && { ...deal, assignee },
      );
      void queryClient.invalidateQueries({
        queryKey: queryKeys.aiActions.agents(),
      });
      // A handoff that waited here is closed when a person takes it.
      void queryClient.invalidateQueries({
        queryKey: queryKeys.aiActions.actionLists(),
      });
      void queryClient.invalidateQueries({
        queryKey: queryKeys.aiActions.summary(),
      });
    },
    onError: (error) => handleError(error),
    onSettled: () => refresh(pipelineId),
  });
}

/** What happened to a deal, the newest first. Read again each time its tab
 *  opens: the custom fields and the tags of the deal write in it too. */
export function useDealHistory(pipelineId: string, id: string) {
  return useQuery({
    queryKey: queryKeys.pipeline.dealHistory(pipelineId, id),
    queryFn: ({ signal }) => repositories.pipeline.getDealHistory(id, signal),
    staleTime: 0,
  });
}

/** Writes a note in the deal: its history, open then, shows it. */
export function useAddDealNote(pipelineId: string, id: string) {
  const queryClient = useQueryClient();
  const { handleError } = useErrorHandler();
  return useMutation({
    mutationFn: (text: string) => repositories.pipeline.addDealNote(id, text),
    onSuccess: () =>
      queryClient.invalidateQueries({
        queryKey: queryKeys.pipeline.dealHistory(pipelineId, id),
      }),
    onError: (error) => handleError(error),
  });
}

/** The deal's contact was saved: its card and the deal read it again. */
export function useRefreshDealContact(pipelineId: string) {
  const queryClient = useQueryClient();
  return (dealId: string) =>
    Promise.all([
      queryClient.invalidateQueries({
        queryKey: queryKeys.pipeline.deals(pipelineId),
      }),
      queryClient.invalidateQueries({
        queryKey: queryKeys.pipeline.deal(pipelineId, dealId),
      }),
    ]);
}

/** Read again on a failure too: the deal may be gone already. */
export function useDeleteDeal(pipelineId: string) {
  const refresh = useRefreshDeals();
  const queryClient = useQueryClient();
  const { handleError } = useErrorHandler();
  return useMutation({
    mutationFn: (id: string) => repositories.pipeline.deleteDeal(id),
    onSuccess: (_, id) =>
      queryClient.removeQueries({
        queryKey: queryKeys.pipeline.deal(pipelineId, id),
      }),
    onSettled: () => refresh(pipelineId),
    onError: (error) => handleError(error),
  });
}

export function useBulkDeals(pipelineId: string) {
  return useBulkMutation((input: BulkDealActionDTO, ids) =>
    repositories.pipeline.bulkDeals(pipelineId, input, ids),
  );
}
