import {
  keepPreviousData,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { type ContactBulkAction } from "@pingo/shared-types";
import { repositories } from "@/core/di/repositories";
import { AppError } from "@/core/errors/AppError";
import { queryKeys } from "@/core/query/queryKeys";
import { useErrorHandler } from "@/core/query/useErrorHandler";
import { refreshRefusedTemplates } from "@/modules/custom-fields";
import type {
  ContactFilter,
  CreateContactInput,
  UpdateContactInput,
} from "@/modules/contacts/domain/entities/Contact";

import { toListQuery } from "@/modules/contacts/application/utils/contactFilters";

/** The contacts that match the filter, the newest first, a page at a time
 *  (`limit` a page, the server's own size when not given). */
export function useContactsList(
  filter: ContactFilter,
  enabled = true,
  limit?: number,
) {
  return useInfiniteQuery({
    queryKey: limit
      ? [...queryKeys.contacts.list(filter), limit]
      : queryKeys.contacts.list(filter),
    queryFn: ({ pageParam, signal }) =>
      repositories.contacts.list(
        {
          ...toListQuery(filter, pageParam),
          ...(pageParam ? { includeTotal: false } : {}),
          ...(limit ? { limit } : {}),
        },
        signal,
      ),
    initialPageParam: null as string | null,
    getNextPageParam: (page) => page.nextCursor,
    enabled,
    // Typing or changing a filter keeps the rows on screen until the answer.
    placeholderData: keepPreviousData,
  });
}

/** One contact, by its id: the one a chat is with. A contact that is gone
 *  (deleted: a 404) is not asked for again, and says nothing: the header just
 *  shows no contact. */
export function useContact(id: string | null) {
  return useQuery({
    queryKey: queryKeys.contacts.detail(id ?? ""),
    queryFn: ({ signal }) => repositories.contacts.get(id ?? "", signal),
    enabled: id !== null,
    retry: (failureCount, error) =>
      !(error instanceof AppError && error.statusCode < 500) &&
      failureCount < 2,
  });
}

/** Which contacts a change touched: none read on its own yet (a new one),
 *  these, or any (a run of a bulk action). */
type Touched = "none" | readonly string[] | "any";

/** A change of contacts moves the counts of the tags too, and the chats show
 *  their contact's name and tags. Not awaited by the mutations: with many
 *  pages loaded the refetch is slow, and the change itself is already done. */
function useRefreshContacts() {
  const queryClient = useQueryClient();
  return (touched: Touched) =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: queryKeys.contacts.lists() }),
      ...(touched === "any"
        ? [
            queryClient.invalidateQueries({
              queryKey: queryKeys.contacts.details(),
            }),
          ]
        : touched === "none"
          ? []
          : touched.map((id) =>
              queryClient.invalidateQueries({
                queryKey: queryKeys.contacts.detail(id),
              }),
            )),
      queryClient.invalidateQueries({ queryKey: queryKeys.tags.list() }),
      queryClient.invalidateQueries({
        queryKey: queryKeys.conversations.allChats(),
      }),
    ]);
}

/** The drawer says a refusal beside its field, or in a toast
 *  (`contactErrorOf`). */
export function useCreateContact() {
  const refresh = useRefreshContacts();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateContactInput) =>
      repositories.contacts.create(input),
    onError: (error) => refreshRefusedTemplates(queryClient, error),
    onSuccess: () => {
      void refresh("none");
    },
  });
}

/** No `onError`: the drawer owns it, like `useCreateContact`. */
export function useUpdateContact() {
  const refresh = useRefreshContacts();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: UpdateContactInput }) =>
      repositories.contacts.update(id, input),
    onSuccess: (_contact, { id }) => {
      void refresh([id]);
    },
  });
}

export function useDeleteContact() {
  const refresh = useRefreshContacts();
  const { handleError } = useErrorHandler();
  return useMutation({
    mutationFn: (id: string) => repositories.contacts.delete(id),
    onSuccess: (_result, id) => {
      void refresh([id]);
    },
    onError: (error) => handleError(error),
  });
}

export interface BulkContactsVariables {
  contactIds: string[];
  action: ContactBulkAction;
  tagId?: string;
}

export function useBulkContacts() {
  const client = useQueryClient();
  const { handleError } = useErrorHandler();
  return useMutation({
    retry: false,
    mutationFn: (input: BulkContactsVariables) =>
      repositories.contacts.bulk(input),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: queryKeys.bulkOperations });
    },
    onError: (error) => handleError(error),
  });
}
