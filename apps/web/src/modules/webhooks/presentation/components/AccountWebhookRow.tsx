import { memo } from "react";
import { Button, Flex, Stack, Text } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import { ActionMenu } from "@/shared/components/ui/ActionMenu";
import { StatusBadge } from "@/shared/components/ui/StatusBadge";
import {
  FiEdit2,
  FiPause,
  FiPlay,
  FiSend,
  FiTrash2,
} from "@/shared/components/icons";
import { useNotify } from "@/shared/hooks/useNotify";
import {
  useTestAccountWebhook,
  useUpdateAccountWebhook,
} from "@/modules/webhooks/application/query/useAccountWebhooks";
import type { AccountWebhook } from "@/modules/webhooks/domain/entities/AccountWebhook";

interface AccountWebhookRowProps {
  webhook: AccountWebhook;
  onEdit: (webhook: AccountWebhook) => void;
  onDelete: (webhook: AccountWebhook) => void;
  onShowFailed: (webhook: AccountWebhook) => void;
}

/** One webhook: where it posts, what it hears, whether it runs, and what it
 *  never took. */
export const AccountWebhookRow = memo(function AccountWebhookRow({
  webhook,
  onEdit,
  onDelete,
  onShowFailed,
}: AccountWebhookRowProps) {
  const { t } = useTranslation("webhooks");
  const { showSuccess, showError } = useNotify();
  const update = useUpdateAccountWebhook();
  const test = useTestAccountWebhook();
  const { paused, pipelineIds, eventTypes, failed } = webhook;
  const address = webhook.url.replace(/^https:\/\//, "");

  const setPaused = (isPaused: boolean) =>
    update.mutate(
      { id: webhook.id, input: { paused: isPaused } },
      {
        onSuccess: () =>
          showSuccess(t(isPaused ? "row.stopped" : "row.resumed")),
      },
    );

  const handleTest = () => {
    const [eventType] = eventTypes;
    if (!eventType) return;
    const event = t(`events.${eventType}`);
    test.mutate(
      { id: webhook.id, eventType },
      {
        onSuccess: ({ delivered, statusCode, error, latencyMs }) =>
          delivered
            ? showSuccess(
                t("test.delivered", {
                  event,
                  status: statusCode,
                  latency: latencyMs,
                }),
              )
            : showError(
                null,
                t("test.failed", {
                  event,
                  reason:
                    statusCode !== null
                      ? `HTTP ${statusCode}`
                      : t(`errors.${error ?? "http_error"}`),
                }),
              ),
      },
    );
  };

  return (
    <Flex
      as="li"
      align="center"
      gap="3"
      px="4"
      py="3.5"
      borderTopWidth="1px"
      borderColor="border.subtle"
      _first={{ borderTopWidth: 0 }}
      data-cy="account-webhook"
    >
      <Stack gap="1" flex="1" minW={0}>
        <Flex align="center" gap="2.5" minW={0}>
          <Text
            textStyle="mono"
            fontSize="sm"
            color="text.primary"
            truncate
            title={webhook.url}
          >
            {address}
          </Text>
          <StatusBadge
            flexShrink={0}
            status={
              !paused
                ? "success"
                : paused.reason === "manual"
                  ? "neutral"
                  : "error"
            }
            label={t(paused ? "row.paused" : "row.active")}
          />
        </Flex>
        <Text fontSize="xs" color="text.muted">
          {t("row.events", { count: eventTypes.length })}
          {pipelineIds.length > 0
            ? ` · ${t("row.pipelines", { count: pipelineIds.length })}`
            : ""}
        </Text>
        {paused && paused.reason !== "manual" ? (
          <Text fontSize="xs" color="status.error.fg">
            {t(`row.reason.${paused.reason}`)}
          </Text>
        ) : null}
      </Stack>
      {failed > 0 ? (
        <Button
          variant="outline"
          size="xs"
          flexShrink={0}
          onClick={() => onShowFailed(webhook)}
        >
          {t("row.failed", { count: failed })}
        </Button>
      ) : null}
      {paused ? (
        <Button
          size="xs"
          flexShrink={0}
          loading={update.isPending}
          onClick={() => setPaused(false)}
          aria-label={t("row.resumeLabel", { address })}
        >
          {t("row.resume")}
        </Button>
      ) : null}
      <ActionMenu
        triggerLabel={t("row.actions", { address })}
        items={[
          {
            label: t("row.edit"),
            icon: FiEdit2,
            onClick: () => onEdit(webhook),
          },
          {
            label: t("test.action"),
            icon: FiSend,
            onClick: handleTest,
            isDisabled: test.isPending,
          },
          paused
            ? {
                label: t("row.resume"),
                icon: FiPlay,
                onClick: () => setPaused(false),
              }
            : {
                label: t("row.pause"),
                icon: FiPause,
                onClick: () => setPaused(true),
              },
          {
            label: t("row.delete"),
            icon: FiTrash2,
            onClick: () => onDelete(webhook),
            isDanger: true,
          },
        ]}
      />
    </Flex>
  );
});
