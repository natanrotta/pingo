import { memo } from "react";
import { Box, Flex, Icon, IconButton, Text } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import { FiAlertCircle, FiEdit2, FiTrash2 } from "@/shared/components/icons";
import { AgentAvatar } from "@/shared/components/ui/AgentAvatar";
import { formatSchedule } from "@/shared/utils/scheduleInput";
import type { ScheduledMessage } from "@/modules/conversations/domain/entities/ScheduledMessage";

interface ScheduledMessageRowProps {
  message: ScheduledMessage;
  /** Nothing can be changed now (the composer is blocked too). */
  isDisabled: boolean;
  onEdit: (message: ScheduledMessage) => void;
  onCancel: (message: ScheduledMessage) => void;
}

/** One scheduled message of the strip: when, what, and why it failed. What an
 *  agent scheduled says so, and is only canceled: the text is the agent's. */
export const ScheduledMessageRow = memo(function ScheduledMessageRow({
  message,
  isDisabled,
  onEdit,
  onCancel,
}: ScheduledMessageRowProps) {
  const { t } = useTranslation("conversations");
  const { author } = message;
  const isFailed = message.status === "FAILED";
  const when = t("scheduled.when", formatSchedule(message.scheduledAt));
  return (
    <Flex
      as="li"
      align="flex-start"
      gap="2"
      py="1.5"
      data-cy="scheduled-message"
      data-status={message.status}
    >
      <Box flex="1" minW={0}>
        <Text
          textStyle="numeric"
          fontSize="xs"
          color={isFailed ? "status.error.fg" : "text.muted"}
        >
          {isFailed ? t("scheduled.failedAt", { when }) : when}
        </Text>
        {author.type === "agent" ? (
          <Flex
            align="center"
            gap="1"
            mt="0.5"
            data-cy="scheduled-message-agent"
          >
            <AgentAvatar color={author.color} size={14} />
            <Text fontSize="xs" color="text.secondary" truncate>
              {author.name}
            </Text>
          </Flex>
        ) : null}
        <Text fontSize="sm" color="text.primary" lineClamp={2}>
          {message.body}
        </Text>
        {message.cancelOnReply && !isFailed ? (
          <Text fontSize="xs" color="text.muted">
            {t("scheduled.cancelsOnReply")}
          </Text>
        ) : null}
        {message.error ? (
          <Flex align="center" gap="1" mt="0.5" color="status.error.fg">
            <Icon boxSize="3" aria-hidden>
              <FiAlertCircle />
            </Icon>
            <Text fontSize="xs" data-cy="scheduled-message-error">
              {message.error.message}
            </Text>
          </Flex>
        ) : null}
      </Box>
      {author.type === "agent" ? null : (
        <IconButton
          variant={"quiet" as "ghost"}
          size="xs"
          aria-label={t(isFailed ? "scheduled.reschedule" : "scheduled.edit")}
          disabled={isDisabled}
          onClick={() => onEdit(message)}
          data-cy="scheduled-message-edit"
        >
          <Icon boxSize="3.5">
            <FiEdit2 />
          </Icon>
        </IconButton>
      )}
      <IconButton
        variant={"quiet" as "ghost"}
        size="xs"
        aria-label={t("scheduled.cancel")}
        disabled={isDisabled}
        onClick={() => onCancel(message)}
        data-cy="scheduled-message-cancel"
      >
        <Icon boxSize="3.5">
          <FiTrash2 />
        </Icon>
      </IconButton>
    </Flex>
  );
});
