import { useQuery } from "@tanstack/react-query";
import { repositories } from "@/core/di/repositories";
import { queryKeys } from "@/core/query/queryKeys";
import { pipelineOptions } from "@/shared/utils/pipelineOptions";

/** The pipelines an agent can hear, to choose from. The list is the one of the
 *  `pipeline` module (same key), so one just created is here too. */
export function useAgentPipelines(enabled: boolean) {
  return useQuery({
    enabled,
    queryKey: queryKeys.pipeline.groups(),
    queryFn: ({ signal }) => repositories.pipeline.listGroups(signal),
    select: pipelineOptions,
  });
}
