import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { repositories } from "@/core/di/repositories";
import { queryKeys } from "@/core/query/queryKeys";
import { STALE_TIMES } from "@/core/query/staleTimes";
import { useErrorHandler } from "@/core/query/useErrorHandler";
import { refreshRefusedTemplates } from "@/modules/custom-fields";
import type {
  PipelineWebhook,
  SavePipelineWebhookInput,
  WebhookAssigneeTarget,
} from "@/modules/pipeline/domain/entities/Pipeline";

/** The origin's inbound webhooks; none read with no id. Submissions arrive
 *  from outside, so the counts are read again each time the modal opens and
 *  every half minute while it is open. */
export function usePipelineWebhooks(pipelineId: string | undefined) {
  return useQuery({
    queryKey: queryKeys.pipeline.webhooks(pipelineId ?? ""),
    queryFn: ({ signal }) =>
      repositories.pipeline.listWebhooks(pipelineId ?? "", signal),
    enabled: Boolean(pipelineId),
    staleTime: STALE_TIMES.volatile,
    refetchOnMount: "always",
    refetchInterval: STALE_TIMES.subscription,
  });
}

/** Puts the webhook answered in the list of its origin (in its place, or at
 *  the end), and takes it out of the list it left. */
function useWriteWebhook(pipelineId: string) {
  const queryClient = useQueryClient();
  return (webhook: PipelineWebhook) => {
    const key = queryKeys.pipeline.webhooks(pipelineId);
    if (webhook.pipelineId !== pipelineId) {
      queryClient.setQueryData<PipelineWebhook[]>(key, (list) =>
        list?.filter(({ id }) => id !== webhook.id),
      );
      void queryClient.invalidateQueries({
        queryKey: queryKeys.pipeline.webhooks(webhook.pipelineId),
      });
    } else {
      queryClient.setQueryData<PipelineWebhook[]>(key, (list) => {
        if (!list) return list;
        return list.some(({ id }) => id === webhook.id)
          ? list.map((item) => (item.id === webhook.id ? webhook : item))
          : [...list, webhook];
      });
    }
    return queryClient.invalidateQueries({ queryKey: key });
  };
}

/** The form keeps what was typed and says why in a toast; refused for a custom
 *  field that is gone, the templates are read again and its line says so. */
export function useCreatePipelineWebhook(pipelineId: string) {
  const queryClient = useQueryClient();
  const write = useWriteWebhook(pipelineId);
  return useMutation({
    mutationFn: (input: SavePipelineWebhookInput) =>
      repositories.pipeline.createWebhook(pipelineId, input),
    onError: (error) => refreshRefusedTemplates(queryClient, error),
    onSuccess: write,
  });
}

/** Fails like `useCreatePipelineWebhook`. A webhook moved to another
 *  origin leaves this list. */
export function useUpdatePipelineWebhook(pipelineId: string) {
  const queryClient = useQueryClient();
  const write = useWriteWebhook(pipelineId);
  return useMutation({
    mutationFn: ({
      id,
      input,
    }: {
      id: string;
      input: SavePipelineWebhookInput;
    }) => repositories.pipeline.updateWebhook(id, input),
    onError: (error) => refreshRefusedTemplates(queryClient, error),
    onSuccess: write,
  });
}

/** On or paused: the switch turns at once, and back when it fails. */
export function useSetPipelineWebhookActive(pipelineId: string) {
  const queryClient = useQueryClient();
  const write = useWriteWebhook(pipelineId);
  const { handleError } = useErrorHandler();
  const key = queryKeys.pipeline.webhooks(pipelineId);
  return useMutation({
    mutationFn: ({ id, isActive }: { id: string; isActive: boolean }) =>
      repositories.pipeline.setWebhookActive(id, isActive),
    onMutate: async ({ id, isActive }) => {
      await queryClient.cancelQueries({ queryKey: key });
      const previous = queryClient.getQueryData<PipelineWebhook[]>(key);
      queryClient.setQueryData<PipelineWebhook[]>(key, (list) =>
        list?.map((item) => (item.id === id ? { ...item, isActive } : item)),
      );
      return { previous };
    },
    onError: (error, _input, context) => {
      if (context?.previous) queryClient.setQueryData(key, context.previous);
      handleError(error);
    },
    onSuccess: write,
  });
}

/** Whom a webhook can give its leads to; read only for an ADMIN, the only one
 *  who chooses. */
export function useWebhookAssignees(isEnabled: boolean) {
  return useQuery({
    queryKey: queryKeys.pipeline.webhookAssignees(),
    queryFn: ({ signal }) => repositories.pipeline.listWebhookAssignees(signal),
    enabled: isEnabled,
    staleTime: STALE_TIMES.volatile,
  });
}

/** Refused for one that was turned off or left meanwhile, the choices are
 *  read again. */
export function useSetWebhookAssignee(pipelineId: string) {
  const queryClient = useQueryClient();
  const write = useWriteWebhook(pipelineId);
  const { handleError } = useErrorHandler();
  return useMutation({
    mutationFn: ({
      id,
      assignee,
    }: {
      id: string;
      assignee: WebhookAssigneeTarget;
    }) => repositories.pipeline.setWebhookAssignee(id, assignee),
    onSuccess: write,
    onError: (error) => {
      void queryClient.invalidateQueries({
        queryKey: queryKeys.pipeline.webhookAssignees(),
      });
      handleError(error);
    },
  });
}

/** For good. Read again on a failure too: it may be gone already. */
export function useDeletePipelineWebhook(pipelineId: string) {
  const queryClient = useQueryClient();
  const { handleError } = useErrorHandler();
  const key = queryKeys.pipeline.webhooks(pipelineId);
  return useMutation({
    mutationFn: (id: string) => repositories.pipeline.deleteWebhook(id),
    onSuccess: (_answer, id) =>
      queryClient.setQueryData<PipelineWebhook[]>(key, (list) =>
        list?.filter((item) => item.id !== id),
      ),
    onSettled: () => queryClient.invalidateQueries({ queryKey: key }),
    onError: (error) => handleError(error),
  });
}

/** What a JSON would make, simulated: nothing is created. */
export function useTestPipelineWebhook() {
  const { handleError } = useErrorHandler();
  return useMutation({
    mutationFn: ({
      id,
      payload,
    }: {
      id: string;
      payload: Record<string, unknown>;
    }) => repositories.pipeline.testWebhook(id, payload),
    onError: (error) => handleError(error),
  });
}
