import {
  keepPreviousData,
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
 *  time. Pendentes is read again on an interval. */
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
    refetchInterval: tab === "pending" ? AI_ACTIONS_POLL_MS : false,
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
  });
}

type Decision = "assume" | "approve" | "refuse";

/**
 * An answer to a request. The action open in the modal takes the result at
 * once; the two lists, the badge and the agents' counts are read again, also
 * on an error: someone may have answered first (`AI_ACTION_NOT_PENDING`).
 */
function useAiActionDecision(decision: Decision) {
  const queryClient = useQueryClient();
  const { handleError } = useErrorHandler();
  return useMutation({
    mutationFn: (id: string) => repositories.aiActions[decision](id),
    onSuccess: (detail: AiActionDetail) => {
      queryClient.setQueryData(queryKeys.aiActions.action(detail.id), detail);
    },
    onError: (error, id) => {
      handleError(error);
      void queryClient.invalidateQueries({
        queryKey: queryKeys.aiActions.action(id),
      });
    },
    onSettled: () =>
      Promise.all([
        queryClient.invalidateQueries({
          queryKey: queryKeys.aiActions.actionLists(),
        }),
        queryClient.invalidateQueries({
          queryKey: queryKeys.aiActions.summary(),
        }),
        queryClient.invalidateQueries({
          queryKey: queryKeys.aiActions.agents(),
        }),
      ]),
  });
}

/** A handoff: the user becomes the assignee and the agent stops there. */
export function useAssumeAiAction() {
  return useAiActionDecision("assume");
}

export function useApproveAiAction() {
  return useAiActionDecision("approve");
}

/** The chat or the deal of the action goes to the user. */
export function useRefuseAiAction() {
  return useAiActionDecision("refuse");
}
