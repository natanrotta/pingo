import { useQuery } from "@tanstack/react-query";
import { repositories } from "@/core/di/repositories";
import { queryKeys } from "@/core/query/queryKeys";
import { STALE_TIMES } from "@/core/query/staleTimes";

/** The MCP server's tools and prompts, as the server offers them. They change
 *  only with a deploy. */
export function useMcpReference() {
  return useQuery({
    queryKey: queryKeys.account.mcpReference(),
    queryFn: ({ signal }) => repositories.account.getMcpReference(signal),
    staleTime: STALE_TIMES.reference,
  });
}
