import { useCallback } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { repositories } from "@/core/di/repositories";
import { queryKeys } from "@/core/query/queryKeys";
import { useErrorHandler } from "@/core/query/useErrorHandler";
import { useNotify } from "@/shared/hooks/useNotify";
import {
  refreshInboxChats,
  setInboxAssignee,
} from "@/modules/conversations/presentation/hooks/inboxQueries";
import type { ChatAssigneeTarget } from "@/modules/conversations/domain/entities/Conversation";

/**
 * Hands a chat over. Its line and its header say who it is with as soon as
 * the API answers, then every list reads it again, also on a failure: the
 * chat may have changed hands elsewhere. The agents' counts are read again.
 */
export function useSetChatAssignee() {
  const queryClient = useQueryClient();
  const { handleError } = useErrorHandler();
  return useMutation({
    mutationFn: ({
      chatId,
      assignee,
    }: {
      chatId: string;
      assignee: ChatAssigneeTarget;
    }) => repositories.conversations.setAssignee(chatId, assignee),
    onSuccess: (assignee, { chatId }) => {
      setInboxAssignee(queryClient, chatId, assignee);
      void queryClient.invalidateQueries({
        queryKey: queryKeys.conversations.assignees(),
      });
      void queryClient.invalidateQueries({
        queryKey: queryKeys.aiActions.agents(),
      });
      // A handoff that waited here is closed when a person takes it.
      void queryClient.invalidateQueries({
        queryKey: queryKeys.aiActions.actionLists(),
      });
      void queryClient.invalidateQueries({
        queryKey: queryKeys.aiActions.summary(),
      });
    },
    onError: (error) => handleError(error),
    onSettled: (_assignee, _error, { chatId }) => {
      void refreshInboxChats(queryClient, [chatId]);
    },
  });
}

/**
 * The hand-over of an open chat, for its selector and its banner: it says
 * what it did, and whether one is being saved.
 */
export function useChatAssignee(chatId: string) {
  const { t } = useTranslation("conversations");
  const { showSuccess } = useNotify();
  const { mutate, isPending } = useSetChatAssignee();
  const assign = useCallback(
    (assignee: ChatAssigneeTarget) =>
      mutate(
        { chatId, assignee },
        {
          onSuccess: (now) =>
            showSuccess(
              now === null
                ? t("assignee.unassigned")
                : now.type === "user"
                  ? t("assignee.taken")
                  : t("assignee.changed", { name: now.name }),
            ),
        },
      ),
    [mutate, chatId, showSuccess, t],
  );
  return { assign, isSaving: isPending };
}
