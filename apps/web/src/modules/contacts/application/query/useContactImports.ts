import { useCallback, useEffect, useRef } from "react";
import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
} from "@tanstack/react-query";
import { repositories } from "@/core/di/repositories";
import { AppError } from "@/core/errors/AppError";
import { queryKeys } from "@/core/query/queryKeys";
import { useErrorHandler } from "@/core/query/useErrorHandler";
import { useLiveEvents } from "@/shared/hooks/useLiveEvents";
import type {
  ContactImport,
  ContactImportMapping,
} from "@/modules/contacts/domain/entities/ContactImport";

/** While one runs, it is read again this often: the live stream may be down. */
export const CONTACT_IMPORT_POLL_MS = 2_500;

const HISTORY_PAGE_SIZE = 20;

const CURRENT = queryKeys.contactImports.current();

export const isContactImportRunning = (
  item: Pick<ContactImport, "status"> | null | undefined,
): boolean => item?.status === "PROCESSING";

/**
 * The one running, or, when none runs, the one this tab followed as it ended
 * (so the widget can tell how it went until it lets it go).
 */
async function readCurrent(
  queryClient: QueryClient,
  signal: AbortSignal,
): Promise<ContactImport | null> {
  const active = await repositories.contactImports.active(signal);
  if (active) return active;
  const known = queryClient.getQueryData<ContactImport | null>(CURRENT);
  if (!known || !isContactImportRunning(known)) return known ?? null;
  try {
    return await repositories.contactImports.get(known.id, signal);
  } catch (error) {
    // Gone (removed meanwhile): nothing to follow. Anything else keeps what
    // the cache had, to read again on the next turn.
    if (error instanceof AppError && error.statusCode === 404) return null;
    throw error;
  }
}

/** The contacts (and the tags the file brought) are read again. */
function refreshImported(queryClient: QueryClient) {
  void queryClient.invalidateQueries({ queryKey: queryKeys.contacts.all });
  void queryClient.invalidateQueries({ queryKey: queryKeys.tags.all });
  void queryClient.invalidateQueries({
    queryKey: queryKeys.contactImports.history(),
  });
}

const currentQuery = (queryClient: QueryClient) => ({
  queryKey: CURRENT,
  queryFn: ({ signal }: { signal: AbortSignal }) =>
    readCurrent(queryClient, signal),
  refetchInterval: (query: { state: { data?: ContactImport | null } }) =>
    isContactImportRunning(query.state.data) ? CONTACT_IMPORT_POLL_MS : false,
  refetchOnWindowFocus: false,
});

/** The import of contacts the screens follow (see `useContactImportSync`). */
export function useCurrentContactImport() {
  const queryClient = useQueryClient();
  const query = useQuery(currentQuery(queryClient));

  /** The widget lets an ended import go. */
  const dismiss = useCallback(
    () => queryClient.setQueryData<ContactImport | null>(CURRENT, null),
    [queryClient],
  );

  return { current: query.data ?? null, isLoading: query.isLoading, dismiss };
}

/**
 * Keeps the followed import current, mounted once (the widget): the live
 * stream carries its numbers (`contact_import.progress`), and it is read
 * again every few seconds while it runs. Once it ends it is read whole (the
 * event has no reason of a failure) and the contacts are read again.
 */
export function useContactImportSync() {
  const queryClient = useQueryClient();
  const { current } = useCurrentContactImport();

  useLiveEvents({
    onEvent: (event) => {
      if (event.type !== "contact_import.progress" || !event.contactImport) {
        return;
      }
      const progress = event.contactImport;
      const known = queryClient.getQueryData<ContactImport | null>(CURRENT);
      if (known?.id !== progress.id) {
        // Started in another tab: read it whole.
        if (isContactImportRunning(progress)) {
          void queryClient.invalidateQueries({ queryKey: CURRENT });
        }
        return;
      }
      queryClient.setQueryData<ContactImport | null>(CURRENT, {
        ...known,
        ...progress,
      });
      if (!isContactImportRunning(progress)) {
        void repositories.contactImports
          .get(progress.id)
          .then((ended) =>
            queryClient.setQueryData<ContactImport | null>(CURRENT, (now) =>
              now?.id === ended.id ? ended : now,
            ),
          )
          .catch(() => undefined);
      }
    },
    onResync: () => void queryClient.invalidateQueries({ queryKey: CURRENT }),
  });

  // The end of one this tab watched run: what it imported shows.
  const wasRunning = useRef<string | null>(null);
  useEffect(() => {
    if (isContactImportRunning(current)) {
      wasRunning.current = current?.id ?? null;
      return;
    }
    if (current && wasRunning.current === current.id) {
      wasRunning.current = null;
      refreshImported(queryClient);
    }
  }, [current, queryClient]);
}

/** Sends the CSV; the step says what went wrong. */
export function useUploadContactImport() {
  return useMutation({
    mutationFn: ({
      file,
      onProgress,
    }: {
      file: File;
      onProgress: (ratio: number) => void;
    }) => repositories.contactImports.upload(file, { onProgress }),
  });
}

/** Starts it: the widget follows it at once. */
export function useStartContactImport() {
  const queryClient = useQueryClient();
  const { handleError } = useErrorHandler();
  return useMutation({
    mutationFn: ({
      id,
      mapping,
    }: {
      id: string;
      mapping: ContactImportMapping;
    }) => repositories.contactImports.start(id, mapping),
    onSuccess: (started) => {
      queryClient.setQueryData<ContactImport | null>(CURRENT, started);
      void queryClient.invalidateQueries({
        queryKey: queryKeys.contactImports.history(),
      });
    },
    onError: (error) => handleError(error),
  });
}

export function useCancelContactImport() {
  const queryClient = useQueryClient();
  const { handleError } = useErrorHandler();
  return useMutation({
    mutationFn: (id: string) => repositories.contactImports.cancel(id),
    onSuccess: (ended) => {
      if (ended) queryClient.setQueryData<ContactImport | null>(CURRENT, ended);
      refreshImported(queryClient);
    },
    onError: (error) => handleError(error),
  });
}

export function useDeleteContactImport() {
  const queryClient = useQueryClient();
  const { handleError } = useErrorHandler();
  return useMutation({
    mutationFn: (id: string) => repositories.contactImports.remove(id),
    onSuccess: (_, id) => {
      void queryClient.invalidateQueries({
        queryKey: queryKeys.contactImports.history(),
      });
      // The widget does not keep telling of one that is gone.
      queryClient.setQueryData<ContactImport | null>(CURRENT, (current) =>
        current?.id === id ? null : current,
      );
    },
    onError: (error) => handleError(error),
  });
}

/** The imports that started, 20 at a time. */
export function useContactImportHistory(enabled = true) {
  const query = useInfiniteQuery({
    queryKey: queryKeys.contactImports.history(),
    queryFn: ({ pageParam, signal }) =>
      repositories.contactImports.list(
        {
          ...(pageParam ? { cursor: pageParam } : {}),
          limit: HISTORY_PAGE_SIZE,
        },
        signal,
      ),
    initialPageParam: null as string | null,
    getNextPageParam: (page) => page.nextCursor,
    enabled,
  });
  const imports = query.data?.pages.flatMap((page) => page.imports) ?? [];
  return { ...query, imports };
}
