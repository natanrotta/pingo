import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { BulkOperationDTO } from "@pingo/shared-types";
import { useErrorHandler } from "@/core/query/useErrorHandler";
import { queryKeys } from "@/core/query/queryKeys";

// One request transfers the complete selection to the server. Never resubmit
// a destructive command on a network error: the worker may already own it.
export function useBulkMutation<T>(
  send: (input: T, ids: string[]) => Promise<BulkOperationDTO>,
) {
  const client = useQueryClient();
  const { handleError } = useErrorHandler();
  return useMutation({
    retry: false,
    mutationFn: ({ input, ids }: { input: T; ids: string[] }) =>
      send(input, ids),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: queryKeys.bulkOperations });
    },
    onError: (error) => handleError(error),
  });
}
