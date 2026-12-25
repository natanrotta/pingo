import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { repositories } from "@/core/di/repositories";
import { queryKeys } from "@/core/query/queryKeys";
import { STALE_TIMES } from "@/core/query/staleTimes";
import { useBulkMutation } from "@/shared/hooks/useBulkMutation";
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
  { isTyping = false } = {},
) {
  return useQuery({
    queryKey: queryKeys.customFields.record(kind, recordId ?? ""),
    queryFn: ({ signal }) =>
      repositories.customFields.getRecord(kind, recordId!, signal),
    enabled: recordId !== null,
    // Anyone of the team may be filling it too.
    staleTime: STALE_TIMES.volatile,
    // A field that left meanwhile would take what is typed in it, unsaid.
    refetchOnWindowFocus: !isTyping,
    refetchOnReconnect: !isTyping,
  });
}

/** What links, unlinks, updates, takes out a field and answers: each write
 *  brings the record back. */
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
  const upgrade = useMutation({
    mutationFn: (templateId: string) =>
      repositories.customFields.upgradeTemplate(kind, id, templateId),
    ...shared,
  });
  const hideField = useMutation({
    mutationFn: (field: { templateId: string; fieldId: string }) =>
      repositories.customFields.hideField(
        kind,
        id,
        field.templateId,
        field.fieldId,
      ),
    ...shared,
  });
  return { link, unlink, upgrade, hideField, saveValues };
}

export function useBulkTemplate(kind: RecordKind, action: "link" | "unlink") {
  const client = useQueryClient();
  return useBulkMutation(
    (templateId: string, batch) =>
      repositories.customFields.bulkTemplate(kind, templateId, action, batch),
    () =>
      client.invalidateQueries({ queryKey: queryKeys.customFields.records() }),
  );
}
