import { useCallback, useEffect } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { LiveEventDTO } from "@pingo/shared-types";
import { repositories } from "@/core/di/repositories";
import { queryKeys } from "@/core/query/queryKeys";
import { useErrorHandler } from "@/core/query/useErrorHandler";
import { useLiveEvents } from "@/shared/hooks/useLiveEvents";
import { usePageReturn } from "@/shared/hooks/usePageReturn";
import { nextSettleDelay } from "@/modules/conversations/presentation/utils/scheduledMessages";
import type {
  ScheduledMessage,
  ScheduledMessageDraft,
} from "@/modules/conversations/domain/entities/ScheduledMessage";

/** While one is past its time and not settled yet (a send that takes long,
 *  a job that waits), the list is read again this often. */
const OVERDUE_POLL_MS = 15_000;
/** A timer never waits longer than this (the browser's own limit is 24 days). */
const MAX_TIMER_MS = 6 * 3600_000;

const EMPTY: readonly ScheduledMessage[] = [];

/** A scheduled message that is sent shows up as a new message of the chat, and
 *  the person's answer may call one off. */
const MESSAGE_EVENT: LiveEventDTO["type"] = "message.created";
/** An agent that schedules one tells it as a change of the chat. */
const CHAT_EVENT: LiveEventDTO["type"] = "chat.updated";

/**
 * The messages of a chat that wait for their time, or that failed. The list is
 * read again when one's time comes (and, while one stays past its time, every
 * 15 s), when the chat gets a new message (one of them may be it) or changes
 * (an agent may have scheduled one), and when the page is come back to.
 */
export function useScheduledMessages(chatId: string) {
  const queryClient = useQueryClient();
  const queryKey = queryKeys.conversations.scheduled(chatId);
  const query = useQuery({
    queryKey,
    queryFn: ({ signal }) =>
      repositories.scheduledMessages.list(chatId, signal),
    refetchInterval: ({ state }) =>
      nextSettleDelay(state.data ?? EMPTY, Date.now()) === 0
        ? OVERDUE_POLL_MS
        : false,
  });
  const items = query.data ?? EMPTY;

  const refresh = useCallback(
    () =>
      void queryClient.invalidateQueries({
        queryKey: queryKeys.conversations.scheduled(chatId),
        exact: true,
      }),
    [queryClient, chatId],
  );

  useEffect(() => {
    const delay = nextSettleDelay(items, Date.now());
    // Past its time already: the poll above has it.
    if (delay === null || delay === 0) return;
    const timer = setTimeout(refresh, Math.min(delay, MAX_TIMER_MS));
    return () => clearTimeout(timer);
  }, [items, refresh]);

  const hasItems = items.length > 0;
  useLiveEvents({
    onEvent: (event) => {
      if (event.chatId !== chatId) return;
      if (
        event.type === CHAT_EVENT ||
        (hasItems && event.type === MESSAGE_EVENT)
      ) {
        refresh();
      }
    },
    onResync: refresh,
  });
  usePageReturn(refresh);

  return { items, isLoading: query.isLoading };
}

/** The list of the chat is read again after every change, a refused one too:
 *  the message may have been sent or canceled meanwhile. */
function useScheduledChange<TInput, TResult>(
  chatId: string,
  mutationFn: (input: TInput) => Promise<TResult>,
) {
  const queryClient = useQueryClient();
  const { handleError } = useErrorHandler();
  return useMutation({
    mutationFn,
    onError: (error) => handleError(error),
    onSettled: () =>
      queryClient.invalidateQueries({
        queryKey: queryKeys.conversations.scheduled(chatId),
        exact: true,
      }),
  });
}

/** "Agendar mensagem": a text for the chat, at a time. */
export function useScheduleMessage(chatId: string) {
  return useScheduledChange(chatId, (draft: ScheduledMessageDraft) =>
    repositories.scheduledMessages.create(chatId, draft),
  );
}

/** Edits the text or moves the time of a scheduled message. */
export function useUpdateScheduledMessage(chatId: string) {
  return useScheduledChange(
    chatId,
    ({ id, ...draft }: Partial<ScheduledMessageDraft> & { id: string }) =>
      repositories.scheduledMessages.update(id, draft),
  );
}

/** "Cancelar agendamento". */
export function useCancelScheduledMessage(chatId: string) {
  return useScheduledChange(chatId, (id: string) =>
    repositories.scheduledMessages.cancel(id),
  );
}
