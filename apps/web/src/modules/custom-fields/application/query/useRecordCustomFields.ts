import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { repositories } from "@/core/di/repositories";
import { queryKeys } from "@/core/query/queryKeys";
import { STALE_TIMES } from "@/core/query/staleTimes";
import { useErrorHandler } from "@/core/query/useErrorHandler";
import type {
  CustomFieldValues,
  RecordCustomFields,
  RecordKind,
} from "@/modules/custom-fields/domain/entities/CustomField";

/** The templates and answers of a contact or a deal; `null` reads nothing (a
 *  record not created yet). */
export function useRecordCustomFields(
  kind: RecordKind,
  recordId: string | null,
) {
  return useQuery({
    queryKey: queryKeys.customFields.record(kind, recordId ?? ""),
    queryFn: ({ signal }) =>
      repositories.customFields.getRecord(kind, recordId!, signal),
    enabled: recordId !== null,
    // Anyone of the team may be filling it too.
    staleTime: STALE_TIMES.volatile,
  });
}

/** What links, unlinks and answers: each write brings the record back. */
export function useRecordCustomFieldsMutations(
  kind: RecordKind,
  recordId: string | null,
) {
  const queryClient = useQueryClient();
  const { handleError } = useErrorHandler();
  const queryKey = queryKeys.customFields.record(kind, recordId ?? "");
  const id = recordId ?? "";
  const shared = {
    onMutate: () => queryClient.cancelQueries({ queryKey }),
    onSuccess: (record: RecordCustomFields) => {
      queryClient.setQueryData(queryKey, record);
    },
    onError: (error: unknown) => {
      handleError(error);
      // A template changed or deleted meanwhile: show what there is now.
      void queryClient.invalidateQueries({ queryKey });
    },
  };
  const link = useMutation({
    mutationFn: (templateId: string) =>
      repositories.customFields.linkTemplate(kind, id, templateId),
    ...shared,
  });
  const unlink = useMutation({
    mutationFn: (templateId: string) =>
      repositories.customFields.unlinkTemplate(kind, id, templateId),
    ...shared,
  });
  const saveValues = useMutation({
    mutationFn: (values: CustomFieldValues) =>
      repositories.customFields.saveValues(kind, id, values),
    ...shared,
  });
  return { link, unlink, saveValues };
}
