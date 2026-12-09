import { useCallback, useId, useState } from "react";
import { Box, chakra, Flex, Icon } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import { FiChevronDown, FiChevronUp, FiClock } from "@/shared/components/icons";
import { ConfirmDialog } from "@/shared/components/ui/ConfirmDialog";
import { useNotify } from "@/shared/hooks/useNotify";
import { formatSchedule } from "@/shared/utils/scheduleInput";
import { ScheduleMessageModal } from "@/modules/conversations/presentation/components/ScheduleMessageModal";
import { ScheduledMessageRow } from "@/modules/conversations/presentation/components/ScheduledMessageRow";
import {
  useCancelScheduledMessage,
  useScheduledMessages,
} from "@/modules/conversations/presentation/hooks/useScheduledMessages";
import { summarizeScheduled } from "@/modules/conversations/presentation/utils/scheduledMessages";
import type { ScheduledMessage } from "@/modules/conversations/domain/entities/ScheduledMessage";

interface ScheduledMessagesStripProps {
  chatId: string;
  /** Characters the chat's channel takes, for an edit. */
  maxLength: number;
  /** The composer is blocked: the list is read, not changed. */
  isDisabled?: boolean;
}

/**
 * Above the composer, when the chat has messages that wait for their time or
 * that failed: one line that says how many and when the next goes, and opens
 * the list, where each one is edited (the same modal that schedules) or
 * canceled. A failed one says why, and stays until it is rescheduled or
 * canceled. Nothing is drawn for a chat with none.
 */
export function ScheduledMessagesStrip({
  chatId,
  maxLength,
  isDisabled = false,
}: ScheduledMessagesStripProps) {
  const { t } = useTranslation("conversations");
  const { showSuccess } = useNotify();
  const listId = useId();
  const { items } = useScheduledMessages(chatId);
  const cancel = useCancelScheduledMessage(chatId);
  const [isOpen, setIsOpen] = useState(false);
  const [editing, setEditing] = useState<ScheduledMessage | null>(null);
  const [canceling, setCanceling] = useState<ScheduledMessage | null>(null);

  const closeEdit = useCallback(() => setEditing(null), []);
  const closeCancel = useCallback(() => setCanceling(null), []);

  if (items.length === 0) return null;

  const { waiting, failed, next } = summarizeScheduled(items);
  const confirmCancel = () => {
    if (!canceling) return;
    cancel.mutate(canceling.id, {
      onSuccess: () => showSuccess(t("scheduled.done.canceled")),
      onSettled: closeCancel,
    });
  };

  return (
    <Box
      borderRadius="lg"
      bg="bg.panel"
      borderWidth="1px"
      borderColor={failed.length > 0 ? "status.error.border" : "border.default"}
      data-cy="scheduled-messages"
    >
      <chakra.button
        type="button"
        display="flex"
        alignItems="center"
        gap="2"
        w="full"
        px="3"
        py="2"
        fontSize="xs"
        color="text.secondary"
        textAlign="start"
        borderRadius="lg"
        cursor="pointer"
        aria-expanded={isOpen}
        aria-controls={listId}
        onClick={() => setIsOpen((open) => !open)}
        _focusVisible={{
          outline: "2px solid",
          outlineColor: "border.focus",
          outlineOffset: "1px",
        }}
        data-cy="scheduled-messages-toggle"
      >
        <Icon boxSize="3.5" color="text.muted" aria-hidden>
          <FiClock />
        </Icon>
        <Flex flex="1" minW={0} wrap="wrap" columnGap="2">
          {waiting.length > 0 ? (
            <chakra.span data-cy="scheduled-messages-waiting">
              {t("scheduled.summary.waiting", { count: waiting.length })}
              {next
                ? ` · ${t("scheduled.when", formatSchedule(next.scheduledAt))}`
                : ""}
            </chakra.span>
          ) : null}
          {failed.length > 0 ? (
            <chakra.span
              color="status.error.fg"
              data-cy="scheduled-messages-failed"
            >
              {t("scheduled.summary.failed", { count: failed.length })}
            </chakra.span>
          ) : null}
        </Flex>
        <Icon boxSize="3.5" color="text.muted" aria-hidden>
          {isOpen ? <FiChevronUp /> : <FiChevronDown />}
        </Icon>
      </chakra.button>
      {isOpen ? (
        <Box
          as="ul"
          id={listId}
          listStyleType="none"
          px="3"
          pb="1.5"
          maxH="200px"
          overflowY="auto"
          borderTopWidth="1px"
          borderColor="border.default"
          aria-label={t("scheduled.listLabel")}
        >
          {items.map((message) => (
            <ScheduledMessageRow
              key={message.id}
              message={message}
              isDisabled={isDisabled}
              onEdit={setEditing}
              onCancel={setCanceling}
            />
          ))}
        </Box>
      ) : null}
      {editing ? (
        <ScheduleMessageModal
          isOpen
          onClose={closeEdit}
          chatId={chatId}
          editing={editing}
          maxLength={maxLength}
        />
      ) : null}
      <ConfirmDialog
        isOpen={canceling !== null}
        onClose={closeCancel}
        onConfirm={confirmCancel}
        title={t("scheduled.cancelTitle")}
        description={t("scheduled.cancelDescription")}
        confirmLabel={t("scheduled.cancelConfirm")}
        isLoading={cancel.isPending}
      />
    </Box>
  );
}
