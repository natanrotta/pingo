import { useCallback } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { repositories } from "@/core/di/repositories";
import { queryKeys } from "@/core/query/queryKeys";
import { useErrorHandler } from "@/core/query/useErrorHandler";
import type {
  CreatePipelineGroupInput,
  CreatePipelineInput,
  SavePipelineStagesInput,
  UpdatePipelineGroupInput,
  UpdatePipelineInput,
} from "@/modules/pipeline/domain/entities/Pipeline";

/** Every group, the default first, with its origins and their counts. */
export function usePipelineGroups() {
  return useQuery({
    queryKey: queryKeys.pipeline.groups(),
    queryFn: ({ signal }) => repositories.pipeline.listGroups(signal),
  });
}

/** One origin with its group and stages; none read with no id. */
export function usePipelineDetail(id: string | undefined) {
  return useQuery({
    queryKey: queryKeys.pipeline.detail(id ?? ""),
    queryFn: ({ signal }) =>
      repositories.pipeline.getPipeline(id ?? "", signal),
    enabled: Boolean(id),
    retry: false,
  });
}

export function useInvalidatePipelineGroups() {
  const queryClient = useQueryClient();
  return useCallback(
    () =>
      queryClient.invalidateQueries({ queryKey: queryKeys.pipeline.groups() }),
    [queryClient],
  );
}

/** The selector and the origins read show a group's name, color and emoji,
 *  and an origin's name and group: both are read again after a change. */
function useInvalidatePipeline() {
  const invalidateGroups = useInvalidatePipelineGroups();
  const queryClient = useQueryClient();
  return () =>
    Promise.all([
      invalidateGroups(),
      queryClient.invalidateQueries({ queryKey: queryKeys.pipeline.details() }),
    ]);
}

/** No `onError`: the modal says a taken name beside the field. */
export function useCreatePipelineGroup() {
  const invalidate = useInvalidatePipeline();
  return useMutation({
    mutationFn: (input: CreatePipelineGroupInput) =>
      repositories.pipeline.createGroup(input),
    onSuccess: invalidate,
  });
}

/** No `onError`: the modal owns it, like `useCreatePipelineGroup`. */
export function useUpdatePipelineGroup() {
  const invalidate = useInvalidatePipeline();
  return useMutation({
    mutationFn: ({
      id,
      input,
    }: {
      id: string;
      input: UpdatePipelineGroupInput;
    }) => repositories.pipeline.updateGroup(id, input),
    onSuccess: invalidate,
  });
}

/** Its origins move to the default group. Read again on a failure too: the
 *  group may be gone already. */
export function useDeletePipelineGroup() {
  const invalidate = useInvalidatePipeline();
  const { handleError } = useErrorHandler();
  return useMutation({
    mutationFn: (id: string) => repositories.pipeline.deleteGroup(id),
    onSettled: invalidate,
    onError: (error) => handleError(error),
  });
}

/** No `onError`: the modal says a taken name beside the field. */
export function useCreatePipeline() {
  const queryClient = useQueryClient();
  const invalidate = useInvalidatePipeline();
  return useMutation({
    mutationFn: (input: CreatePipelineInput) =>
      repositories.pipeline.createPipeline(input),
    onSuccess: (detail) => {
      queryClient.setQueryData(
        queryKeys.pipeline.detail(detail.pipeline.id),
        detail,
      );
      return invalidate();
    },
  });
}

/** No `onError`: the modal owns it, like `useCreatePipeline`. */
export function useUpdatePipeline() {
  const invalidate = useInvalidatePipeline();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: UpdatePipelineInput }) =>
      repositories.pipeline.updatePipeline(id, input),
    onSuccess: invalidate,
  });
}

/** After how many days a deal still in its stage is told as stalled; null
 *  tells nothing. */
export function useSetStalledDays() {
  const invalidate = useInvalidatePipeline();
  const { handleError } = useErrorHandler();
  return useMutation({
    mutationFn: ({ id, days }: { id: string; days: number | null }) =>
      repositories.pipeline.setStalledDays(id, days),
    onSuccess: invalidate,
    onError: (error) => handleError(error),
  });
}

/** No `onError`: the editor keeps its changes and says why in a toast. The
 *  board takes the stages saved at once; the selector counts them again. */
export function useSavePipelineStages() {
  const invalidateGroups = useInvalidatePipelineGroups();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      id,
      input,
    }: {
      id: string;
      input: SavePipelineStagesInput;
    }) => repositories.pipeline.savePipelineStages(id, input),
    onSuccess: (detail) => {
      queryClient.setQueryData(
        queryKeys.pipeline.detail(detail.pipeline.id),
        detail,
      );
      // A deleted stage's deals went to Base: the columns change too.
      return Promise.all([
        invalidateGroups(),
        queryClient.invalidateQueries({
          queryKey: queryKeys.pipeline.deals(detail.pipeline.id),
        }),
      ]);
    },
  });
}

/** For good, with its stages and deals. Its board is not removed from the
 *  cache: the page still shows it until it leaves, and a removed query it
 *  observes would be read again (a 404). Read again on a failure too: the
 *  origin may be gone already. */
export function useDeletePipeline() {
  const invalidateGroups = useInvalidatePipelineGroups();
  const { handleError } = useErrorHandler();
  return useMutation({
    mutationFn: (id: string) => repositories.pipeline.deletePipeline(id),
    onSettled: () => invalidateGroups(),
    onError: (error) => handleError(error),
  });
}
