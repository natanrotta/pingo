import {
  type QueryClient,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { repositories } from "@/core/di/repositories";
import { queryKeys } from "@/core/query/queryKeys";
import { useErrorHandler } from "@/core/query/useErrorHandler";
import type {
  CreateTagInput,
  TagWithCount,
  UpdateTagInput,
} from "@/modules/contacts/domain/entities/Contact";

/** Every tag of the account, with how many contacts have it. */
export function useTags(enabled = true) {
  return useQuery({
    queryKey: queryKeys.tags.list(),
    queryFn: ({ signal }) => repositories.tags.list(signal),
    enabled,
  });
}

/** No `onError`: the modal of a new tag says a taken label in place
 *  (`tagErrorKey`), anything else in a toast. The tag joins the list at once,
 *  so a form that picks it (the contact's) knows it before the list is read
 *  again. */
export function useCreateTag() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateTagInput) => repositories.tags.create(input),
    onSuccess: (tag) => {
      queryClient.setQueryData<TagWithCount[]>(queryKeys.tags.list(), (tags) =>
        tags && !tags.some(({ id }) => id === tag.id)
          ? [...tags, { ...tag, contactCount: 0 }]
          : tags,
      );
      return queryClient.invalidateQueries({ queryKey: queryKeys.tags.list() });
    },
  });
}

/** The rows of the lists, and every contact read on its own (a chat's
 *  header), carry the tags' label and color: they are read again. */
function invalidateContactsWithTags(queryClient: QueryClient) {
  void queryClient.invalidateQueries({ queryKey: queryKeys.contacts.lists() });
  void queryClient.invalidateQueries({
    queryKey: queryKeys.contacts.details(),
  });
}

/** No `onError`: the drawer owns it, like `useCreateTag`. */
export function useUpdateTag() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: UpdateTagInput }) =>
      repositories.tags.update(id, input),
    // The tags are one short read; the lists of contacts may be many pages,
    // so they are not awaited.
    onSuccess: () => {
      invalidateContactsWithTags(queryClient);
      return queryClient.invalidateQueries({ queryKey: queryKeys.tags.list() });
    },
  });
}

/** The tag leaves every contact, and the lists filtered by it. */
export function useDeleteTag() {
  const queryClient = useQueryClient();
  const { handleError } = useErrorHandler();
  return useMutation({
    mutationFn: (id: string) => repositories.tags.delete(id),
    // The tags are one short read; the lists of contacts may be many pages,
    // so they are not awaited.
    onSuccess: () => {
      invalidateContactsWithTags(queryClient);
      return queryClient.invalidateQueries({ queryKey: queryKeys.tags.list() });
    },
    onError: (error) => handleError(error),
  });
}
