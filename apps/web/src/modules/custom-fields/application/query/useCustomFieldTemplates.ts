import {
  type QueryClient,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { repositories } from "@/core/di/repositories";
import { AppError } from "@/core/errors/AppError";
import { queryKeys } from "@/core/query/queryKeys";
import { useErrorHandler } from "@/core/query/useErrorHandler";
import type {
  CreateTemplateInput,
  UpdateTemplateInput,
} from "@/modules/custom-fields/domain/entities/CustomField";

/** Every template of the account, by name. `isFresh` reads them again when the
 *  user comes back to the tab. */
export function useCustomFieldTemplates({
  enabled = true,
  isFresh = false,
} = {}) {
  return useQuery({
    queryKey: queryKeys.customFields.templates(),
    queryFn: ({ signal }) => repositories.customFields.listTemplates(signal),
    enabled,
    refetchOnWindowFocus: isFresh ? "always" : false,
  });
}

/** One template and how much it is used, read each time it is opened: an old
 *  version of it cannot be saved. */
export function useCustomFieldTemplate(id: string | null) {
  return useQuery({
    queryKey: queryKeys.customFields.template(id ?? ""),
    queryFn: ({ signal }) => repositories.customFields.getTemplate(id!, signal),
    enabled: id !== null,
    staleTime: 0,
    gcTime: 0,
  });
}

/** The records show the templates too. */
function invalidateTemplates(queryClient: QueryClient) {
  void queryClient.invalidateQueries({
    queryKey: queryKeys.customFields.records(),
  });
  return queryClient.invalidateQueries({
    queryKey: queryKeys.customFields.templates(),
  });
}

/** A creation refused by its custom fields was filled from an old list. */
export function refreshRefusedTemplates(
  queryClient: QueryClient,
  error: unknown,
) {
  if (error instanceof AppError && error.code.startsWith("CUSTOM_FIELD"))
    void invalidateTemplates(queryClient);
}

export function useSaveCustomFieldTemplate(id: string | null) {
  const queryClient = useQueryClient();
  const { handleError } = useErrorHandler();
  return useMutation({
    mutationFn: (input: CreateTemplateInput | UpdateTemplateInput) =>
      id === null
        ? repositories.customFields.createTemplate(input)
        : repositories.customFields.updateTemplate(
            id,
            input as UpdateTemplateInput,
          ),
    onSuccess: () => invalidateTemplates(queryClient),
    onError: (error) => handleError(error),
  });
}

export function useDeleteCustomFieldTemplate() {
  const queryClient = useQueryClient();
  const { handleError } = useErrorHandler();
  return useMutation({
    mutationFn: (id: string) => repositories.customFields.deleteTemplate(id),
    onSuccess: () => invalidateTemplates(queryClient),
    onError: (error) => handleError(error),
  });
}
