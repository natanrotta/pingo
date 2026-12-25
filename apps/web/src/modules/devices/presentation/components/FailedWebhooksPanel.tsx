import { Box } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import { FiAlertTriangle } from "@/shared/components/icons";
import { FailedDeliveryRow } from "@/shared/components/ui/FailedDeliveryRow";
import { Panel } from "@/shared/components/ui/Panel";
import { useNotify } from "@/shared/hooks/useNotify";
import { formatDateTime } from "@/shared/utils/date";
import { ToneTile } from "@/shared/components/ui/ToneTile";
import {
  useResendWebhookDelivery,
  useWebhookDeliveries,
} from "@/modules/devices/presentation/hooks/useDevices";

interface FailedWebhooksPanelProps {
  deviceId: string;
}

/** The webhooks nobody received, to resend. Hidden while there are none. */
export function FailedWebhooksPanel({ deviceId }: FailedWebhooksPanelProps) {
  const { t } = useTranslation("devices");
  const { showSuccess } = useNotify();
  const { data: deliveries = [] } = useWebhookDeliveries(deviceId);
  const resend = useResendWebhookDelivery(deviceId);

  if (deliveries.length === 0) return null;

  return (
    <Panel
      icon={<ToneTile icon={FiAlertTriangle} tone="error" />}
      title={t("failedWebhooks.title")}
      description={t("failedWebhooks.description")}
    >
      <Box as="ul" listStyleType="none" data-cy="failed-webhooks">
        {deliveries.map((delivery) => (
          <FailedDeliveryRow
            key={delivery.id}
            px="4"
            title={t(`webhooks.${delivery.hook}`)}
            summary={`${t("failedWebhooks.summary", {
              date: formatDateTime(delivery.createdAt),
              attempts: delivery.attempts,
            })} ${
              delivery.lastStatusCode !== null
                ? `HTTP ${delivery.lastStatusCode}`
                : delivery.lastError
                  ? t(`failedWebhooks.errors.${delivery.lastError}`, {
                      defaultValue: delivery.lastError,
                    })
                  : ""
            }`}
            resendLabel={t("failedWebhooks.resend")}
            isResending={resend.isPending && resend.variables === delivery.id}
            isDisabled={resend.isPending}
            onResend={() =>
              resend.mutate(delivery.id, {
                onSuccess: () => showSuccess(t("failedWebhooks.resent")),
              })
            }
          />
        ))}
      </Box>
    </Panel>
  );
}
