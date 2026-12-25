import { useCallback } from "react";
import { isAiActionRunning } from "@pingo/shared-types";
import {
  keepPreviousData,
  type QueryClient,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { repositories } from "@/core/di/repositories";
import { queryKeys } from "@/core/query/queryKeys";
import { useErrorHandler } from "@/core/query/useErrorHandler";
import type {
  AiActionDetail,
  AiActionListFilter,
  AiActionListTab,
} from "@/modules/ai-actions/domain/entities/AiAction";

/** A new request shows up without a reload: no live event says it yet. */
export const AI_ACTIONS_POLL_MS = 30_000;
/** An approved action ends in seconds: the screen follows it closely. */
export const RUN_POLL_MS = 2_000;
/** As long as a run may take: past it, the action asks for a person. */
const RUN_CHECKS = 300;
const MAX_FAILED_CHECKS = 5;

/** How many approvals and handoffs wait for the user: the badge of the menu
 *  and of the Pendentes tab. */
export function useAiSummary(enabled = true) {
  return useQuery({
    enabled,
    queryKey: queryKeys.aiActions.summary(),
    queryFn: ({ signal }) => repositories.aiActions.summary(signal),
    refetchInterval: AI_ACTIONS_POLL_MS,
  });
}

/** Pendentes or Histórico under a filter, the newest first, a page at a
 *  time. Pendentes is read again on an interval, a short one while something
 *  approved is running. */
export function useAiActionsList(
  tab: AiActionListTab,
  filter: AiActionListFilter,
) {
  return useInfiniteQuery({
    queryKey: queryKeys.aiActions.actions(tab, filter),
    queryFn: ({ pageParam, signal }) =>
      repositories.aiActions.list(
        { tab, ...filter, ...(pageParam ? { cursor: pageParam } : {}) },
        signal,
      ),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    placeholderData: keepPreviousData,
    refetchInterval: ({ state }) => {
      if (tab !== "pending") return false;
      const isRunning = state.data?.pages.some(({ items }) =>
        items.some(({ status }) => isAiActionRunning(status)),
      );
      return isRunning ? RUN_POLL_MS : AI_ACTIONS_POLL_MS;
    },
  });
}

/**
 * The handoff that waits on a chat or on a deal, if any: what its banner
 * says. Read again with the lists, so an answer anywhere takes it away.
 */
export function useOpenHandoff(
  target: { chatId: string } | { dealId: string },
  enabled = true,
) {
  const filter: AiActionListFilter = { ...target, kinds: ["handoff"] };
  const { data } = useQuery({
    queryKey: queryKeys.aiActions.actions("pending", filter),
    queryFn: ({ signal }) =>
      repositories.aiActions.list(
        { tab: "pending", ...filter, limit: 1 },
        signal,
      ),
    enabled,
    refetchInterval: AI_ACTIONS_POLL_MS,
  });
  return data?.items[0] ?? null;
}

/** An action with its body and what happened to it. */
export function useAiAction(id: string | null) {
  return useQuery({
    queryKey: queryKeys.aiActions.action(id ?? ""),
    queryFn: ({ signal }) =>
      repositories.aiActions.getById(id as string, signal),
    enabled: Boolean(id),
    refetchInterval: ({ state }) =>
      state.data && isAiActionRunning(state.data.status) ? RUN_POLL_MS : false,
  });
}

export type AiActionDecision =
  "approve" | "refuse" | "adjust" | "assume" | "close" | "confirm" | "retry";

/** What a person said of an action. Only an adjustment has a reason. */
type AiActionAnswer =
  | { id: string; decision: Exclude<AiActionDecision, "adjust"> }
  | { id: string; decision: "adjust"; reason: string };

function invalidateLists(queryClient: QueryClient) {
  return Promise.all(
    [
      queryKeys.aiActions.actionLists(),
      queryKeys.aiActions.summary(),
      queryKeys.aiActions.agents(),
    ].map((queryKey) => queryClient.invalidateQueries({ queryKey })),
  );
}

/**
 * An answer to an action. The one open in the modal takes the result at once;
 * the two lists, the badge and the agents' counts are read again, also on an
 * error: someone may have answered first (`AI_ACTION_NOT_PENDING`).
 */
export function useAnswerAiAction() {
  const queryClient = useQueryClient();
  const { handleError } = useErrorHandler();
  return useMutation({
    mutationFn: (answer: AiActionAnswer) =>
      answer.decision === "adjust"
        ? repositories.aiActions.adjust(answer.id, answer.reason)
        : repositories.aiActions[answer.decision](answer.id),
    onSuccess: (detail: AiActionDetail) => {
      queryClient.setQueryData(queryKeys.aiActions.action(detail.id), detail);
    },
    onError: (error, { id }) => {
      handleError(error);
      void queryClient.invalidateQueries({
        queryKey: queryKeys.aiActions.action(id),
      });
    },
    onSettled: () => invalidateLists(queryClient),
  });
}

/**
 * Follows an approved action until it ends, and gives back how: a yes only
 * asks for it to run. It goes on after the modal or the page is closed, and
 * gives up (`null`) after a while or when the action cannot be read.
 */
export function useFollowAiActionRun() {
  const queryClient = useQueryClient();
  return useCallback(
    async (id: string): Promise<AiActionDetail | null> => {
      let failed = 0;
      for (let check = 0; check < RUN_CHECKS; check += 1) {
        await new Promise((resolve) => setTimeout(resolve, RUN_POLL_MS));
        const detail = await queryClient
          .fetchQuery({
            queryKey: queryKeys.aiActions.action(id),
            queryFn: ({ signal }) => repositories.aiActions.getById(id, signal),
            staleTime: 0,
          })
          .catch(() => null);
        failed = detail ? 0 : failed + 1;
        if (failed === MAX_FAILED_CHECKS) return null;
        if (!detail) continue;
        if (!isAiActionRunning(detail.status)) {
          await invalidateLists(queryClient);
          return detail;
        }
      }
      return null;
    },
    [queryClient],
  );
}
