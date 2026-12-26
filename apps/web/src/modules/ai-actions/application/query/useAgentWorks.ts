import {
  useInfiniteQuery,
  useMutation,
  useQueryClient,
} from "@tanstack/react-query";
import { repositories } from "@/core/di/repositories";
import { queryKeys } from "@/core/query/queryKeys";
import { STALE_TIMES } from "@/core/query/staleTimes";
import { useErrorHandler } from "@/core/query/useErrorHandler";

/** The queue of an agent, the newest first. It moves on its own, so it is
 *  read again while it is open. */
export function useAgentWorks(agentId: string) {
  return useInfiniteQuery({
    queryKey: queryKeys.aiActions.works(agentId),
    queryFn: ({ pageParam, signal }) =>
      repositories.agents.listWorks(agentId, pageParam ?? undefined, signal),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    staleTime: STALE_TIMES.volatile,
    refetchOnMount: "always",
    refetchInterval: STALE_TIMES.subscription,
  });
}

export function useResendAgentWork(agentId: string) {
  const queryClient = useQueryClient();
  const { handleError } = useErrorHandler();
  return useMutation({
    mutationFn: (workId: string) =>
      repositories.agents.resendWork(agentId, workId),
    // Also on an error: it may have moved on.
    onSettled: () =>
      queryClient.invalidateQueries({
        queryKey: queryKeys.aiActions.works(agentId),
      }),
    onError: (error) => handleError(error),
  });
}

export function useWorkEvents(agentId: string, workId: string) {
  return useInfiniteQuery({
    queryKey: [...queryKeys.aiActions.works(agentId), workId, "events"],
    queryFn: ({ pageParam, signal }) =>
      repositories.agents.workEvents(agentId, workId, pageParam, signal),
    initialPageParam: 0,
    getNextPageParam: (last) => last.nextAfter ?? undefined,
    refetchOnMount: "always",
    refetchInterval: STALE_TIMES.subscription,
  });
}
export function useWorkExecutions(agentId: string, workId: string) {
  return useInfiniteQuery({
    queryKey: [...queryKeys.aiActions.works(agentId), workId, "executions"],
    queryFn: ({ pageParam, signal }) =>
      repositories.agents.workExecutions(
        agentId,
        workId,
        pageParam ?? undefined,
        signal,
      ),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    refetchOnMount: "always",
    refetchInterval: STALE_TIMES.subscription,
  });
}
export function useWorkAttempts(agentId: string, workId: string) {
  return useInfiniteQuery({
    queryKey: [...queryKeys.aiActions.works(agentId), workId, "attempts"],
    queryFn: ({ pageParam, signal }) =>
      repositories.agents.workAttempts(
        agentId,
        workId,
        pageParam ?? undefined,
        signal,
      ),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    refetchOnMount: "always",
    refetchInterval: STALE_TIMES.subscription,
  });
}
