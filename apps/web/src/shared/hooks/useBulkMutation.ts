import { useMutation } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { MAX_BULK_RECORDS, type BulkResultDTO } from "@pingo/shared-types";
import { useErrorHandler } from "@/core/query/useErrorHandler";
import { useNotify } from "./useNotify";

/** Snapshot the selection at confirmation. Each request is bounded, even
 * when a long list has loaded many pages. Never retry destructive writes. */
export function useBulkMutation<T>(
  send: (input: T, ids: string[]) => Promise<BulkResultDTO>,
  refresh: () => Promise<unknown>,
) {
  const { t } = useTranslation("contacts");
  const { showSuccess, showWarning } = useNotify();
  const { handleError } = useErrorHandler();
  return useMutation({
    retry: false,
    mutationFn: async ({ input, ids }: { input: T; ids: string[] }) => {
      const completed: string[] = [];
      for (let offset = 0; offset < ids.length; offset += MAX_BULK_RECORDS) {
        const batch = ids.slice(offset, offset + MAX_BULK_RECORDS);
        try {
          const result = await send(input, batch);
          const refused = new Set(result.failed.map((item) => item.id));
          completed.push(...batch.filter((id) => !refused.has(id)));
        } catch (error) {
          if (!completed.length) throw error;
          // Keep the current and remaining batches selected if a later request fails.
          break;
        }
      }
      return completed;
    },
    onSuccess: (completed, { ids }) => {
      const failed = ids.length - completed.length;
      if (failed) showWarning(t("bulk.partial", { total: ids.length, failed }));
      else showSuccess(t("bulk.success", { count: ids.length }));
    },
    onError: (error) => handleError(error),
    onSettled: async () => {
      await refresh();
    },
  });
}
