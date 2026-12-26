import { useState } from "react";
import { Box, Skeleton, Stack } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import { AppModal } from "@/shared/components/ui/AppModal";
import { EmptyState } from "@/shared/components/ui/EmptyState";
import { FailedDeliveryRow } from "@/shared/components/ui/FailedDeliveryRow";
import { Notice } from "@/shared/components/ui/Notice";
import { FiCheck } from "@/shared/components/icons";
import { useNotify } from "@/shared/hooks/useNotify";
import { formatDateTime } from "@/shared/utils/date";
import {
  useFailedDeliveries,
  useResendFailedDeliveries,
} from "@/modules/webhooks/application/query/useAccountWebhooks";
import type { AccountWebhook } from "@/modules/webhooks/domain/entities/AccountWebhook";

interface FailedDeliveriesModalProps {
  webhook: AccountWebhook;
  onClose: () => void;
}

/** What a webhook never took, to send again: one, or all of them. A paused
 *  one sends nothing until it is started again. */
export function FailedDeliveriesModal({
  webhook,
  onClose,
}: FailedDeliveriesModalProps) {
  const { t } = useTranslation("webhooks");
  const { t: tc } = useTranslation("common");
  const { showSuccess } = useNotify();
  const query = useFailedDeliveries(webhook.id);
  const resend = useResendFailedDeliveries(webhook.id);
  const deliveries = query.data ?? [];
  const [preview, setPreview] = useState("");
  const version = JSON.stringify([
    webhook.url,
    webhook.failed,
    deliveries.map((item) => item.id),
  ]);
  const reviewing = version === preview;
  const isPaused = webhook.paused !== null;

  const handleResend = (deliveryId?: string) =>
    resend.mutate(deliveryId, {
      onSuccess: (count) => {
        setPreview("");
        showSuccess(t("failed.resent", { count }));
      },
    });

  return (
    <AppModal
      isOpen
      onClose={onClose}
      title={t("failed.title")}
      description={t("failed.description")}
      cancelActionLabel={tc("actions.close")}
      primaryActionLabel={
        deliveries.length > 0
          ? t(reviewing ? "failed.confirmAll" : "failed.all")
          : undefined
      }
      onPrimaryAction={() => (reviewing ? handleResend() : setPreview(version))}
      isPrimaryLoading={resend.isPending && resend.variables === undefined}
      isPrimaryDisabled={isPaused || resend.isPending}
      scrollBehavior="inside"
    >
      <Stack gap="4">
        {reviewing ? (
          <Notice>
            {t("failed.preview", {
              count: webhook.failed,
              host: new URL(webhook.url).host,
              shown: deliveries.length,
            })}
          </Notice>
        ) : null}
        {isPaused ? <Notice>{t("failed.paused")}</Notice> : null}
        {query.isPending ? (
          <Stack gap="3" aria-hidden>
            <Skeleton h="12" />
            <Skeleton h="12" />
          </Stack>
        ) : query.isError ? (
          <Notice tone="error">{t("failed.error")}</Notice>
        ) : deliveries.length === 0 ? (
          <EmptyState
            size="sm"
            icon={FiCheck}
            title={t("failed.empty.title")}
            description={t("failed.empty.description")}
          />
        ) : (
          <Box as="ul" listStyleType="none" data-cy="failed-deliveries">
            {deliveries.map((delivery) => (
              <FailedDeliveryRow
                key={delivery.id}
                title={t(`events.${delivery.eventType}`, {
                  defaultValue: delivery.eventType,
                })}
                summary={`${t("failed.summary", {
                  date: formatDateTime(delivery.createdAt),
                  count: delivery.attempts,
                })} · ${
                  delivery.lastStatusCode !== null
                    ? `HTTP ${delivery.lastStatusCode}`
                    : t(`errors.${delivery.lastError}`, {
                        defaultValue: t("errors.http_error"),
                      })
                }`}
                resendLabel={t("failed.resend")}
                isResending={
                  resend.isPending && resend.variables === delivery.id
                }
                isDisabled={isPaused || resend.isPending}
                onResend={() => handleResend(delivery.id)}
              />
            ))}
          </Box>
        )}
      </Stack>
    </AppModal>
  );
}
