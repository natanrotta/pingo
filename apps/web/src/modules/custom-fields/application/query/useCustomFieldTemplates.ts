import {
  type QueryClient,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { AppError } from "@/core/errors/AppError";
import { repositories } from "@/core/di/repositories";
import { queryKeys } from "@/core/query/queryKeys";
import { useErrorHandler } from "@/core/query/useErrorHandler";
import type {
  CreateTemplateInput,
  CustomFieldTemplateDetail,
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

const ROLLOUT_POLL_MS = 3_000;

const isGone = (error: unknown) =>
  error instanceof AppError && error.statusCode === 404;

/** The template on screen, followed while its changes go to the records that
 *  have it: how many are left, and how it ends. */
export function useTemplateProgress(
  template: CustomFieldTemplateDetail | null,
): CustomFieldTemplateDetail | null {
  const queryClient = useQueryClient();
  const id = template?.id ?? "";
  const isRunning = template?.rollout === "RUNNING";
  const { data, error } = useQuery({
    queryKey: queryKeys.customFields.progress(id),
    queryFn: async ({ signal }) => {
      const read = await repositories.customFields.getTemplate(id, signal);
      if (read.rollout !== "RUNNING")
        void queryClient.invalidateQueries({
          queryKey: queryKeys.customFields.records(),
        });
      return read;
    },
    enabled: isRunning,
    staleTime: 0,
    refetchInterval: ({ state }) =>
      !isGone(state.error) && (!state.data || state.data.rollout === "RUNNING")
        ? ROLLOUT_POLL_MS
        : false,
  });
  // Deleted by somebody else meanwhile: nothing is on its way anymore.
  if (isRunning && isGone(error)) return { ...template, rollout: null };
  return isRunning && data ? data : template;
}

/** From what the API answered: how the last one ended is of the past. */
const followRollout = (
  queryClient: QueryClient,
  template: CustomFieldTemplateDetail,
) =>
  queryClient.setQueryData(
    queryKeys.customFields.progress(template.id),
    template,
  );

/** Who has the template as it is about to be saved: contacts arrive while it
 *  is being written. */
export function useReadTemplateUsage() {
  const { handleError } = useErrorHandler();
  return useMutation({
    mutationFn: (id: string) => repositories.customFields.getTemplate(id),
    onError: (error) => handleError(error),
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
    onSuccess: (template) => {
      followRollout(queryClient, template);
      return invalidateTemplates(queryClient);
    },
    onError: (error) => handleError(error),
  });
}

/** Out of use and off every record, or back. */
export function useArchiveCustomFieldTemplate() {
  const queryClient = useQueryClient();
  const { handleError } = useErrorHandler();
  return useMutation({
    mutationFn: ({ id, isArchived }: { id: string; isArchived: boolean }) =>
      repositories.customFields.archiveTemplate(id, isArchived),
    onSuccess: () => invalidateTemplates(queryClient),
    onError: (error) => handleError(error),
  });
}

/** The last version of a template to every record that has it. */
export function useApplyCustomFieldTemplate() {
  const queryClient = useQueryClient();
  const { handleError } = useErrorHandler();
  return useMutation({
    mutationFn: (id: string) => repositories.customFields.applyTemplate(id),
    onSuccess: (template) => followRollout(queryClient, template),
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
