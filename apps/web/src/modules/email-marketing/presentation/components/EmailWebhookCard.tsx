import { Button, Flex, SimpleGrid, Text } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import {
  EMAIL_WEBHOOK_EVENTS,
  EMAIL_WEBHOOK_UNUSED_EVENTS,
} from "@pingo/shared-types";
import { CopyField } from "@/shared/components/ui/CopyField";
import { InfoRow } from "@/shared/components/ui/InfoRow";
import { Notice } from "@/shared/components/ui/Notice";
import { Panel } from "@/shared/components/ui/Panel";
import { StatusBadge } from "@/shared/components/ui/StatusBadge";
import { useNotify } from "@/shared/hooks/useNotify";
import { formatDateTime } from "@/shared/utils/date";
import type { EmailWebhookStatus } from "@/modules/email-marketing/domain/entities/EmailMarketing";
import { useRegisterEmailWebhook } from "@/modules/email-marketing/presentation/hooks/useEmailConnection";

function EventList({ events }: { events: readonly string[] }) {
  return (
    <Flex gap="1.5" wrap="wrap">
      {events.map((event) => (
        <Text
          key={event}
          as="span"
          textStyle="mono"
          fontSize="xs"
          px="1.5"
          py="0.5"
          borderRadius="sm"
          bg="bg.sunken"
          color="text.secondary"
        >
          {event}
        </Text>
      ))}
    </Flex>
  );
}

/** Pingo's webhook at MillionSend: where it delivers, when the last event
 *  came, what it sends, and "Registrar de novo" (a new secret). */
export function EmailWebhookCard({ webhook }: { webhook: EmailWebhookStatus }) {
  const { t } = useTranslation("emailMarketing");
  const { showSuccess } = useNotify();
  const register = useRegisterEmailWebhook();
  const isRegistered = webhook.registeredAt !== null && webhook.problem === null;

  return (
    <Panel
      title={t("connection.webhook.title")}
      description={t("connection.webhook.description")}
      data-cy="email-webhook-card"
      actions={
        <Flex align="center" gap="2">
          <StatusBadge
            status={isRegistered ? "success" : "warning"}
            label={
              isRegistered
                ? t("connection.webhook.registeredAt") +
                  " " +
                  formatDateTime(webhook.registeredAt as string)
                : t("connection.webhook.notRegistered")
            }
          />
          <Button
            size="xs"
            variant="outline"
            loading={register.isPending}
            onClick={() =>
              register.mutate(undefined, {
                onSuccess: () => showSuccess(t("connection.webhook.registered")),
              })
            }
            data-cy="email-webhook-register"
          >
            {t("connection.webhook.register")}
          </Button>
        </Flex>
      }
    >
      <Flex direction="column" gap="3" px="5" py="5">

      {webhook.problem ? (
        <Notice tone={webhook.problem === "public_url_unusable" ? "warning" : "error"}>
          {t(`connection.webhook.problems.${webhook.problem}`, {
            reason: webhook.problemReason ?? "—",
          })}
        </Notice>
      ) : null}

      <SimpleGrid columns={{ base: 1, md: 2 }} gap="3">
        {webhook.url ? (
          <CopyField
            label={t("connection.webhook.url")}
            value={webhook.url}
            copyLabel={t("connection.webhook.copy")}
          />
        ) : (
          <InfoRow
            label={t("connection.webhook.url")}
            value={t("connection.webhook.noUrl")}
          />
        )}
        <InfoRow
          label={t("connection.webhook.lastEvent")}
          value={
            webhook.lastEventAt
              ? formatDateTime(webhook.lastEventAt)
              : t("connection.webhook.never")
          }
        />
      </SimpleGrid>

      <Flex direction="column" gap="1.5">
        <Text fontSize="xs" color="text.muted">
          {t("connection.webhook.events")}
        </Text>
        <EventList events={EMAIL_WEBHOOK_EVENTS} />
        <Text fontSize="xs" color="text.muted" mt="1">
          {t("connection.webhook.unusedEvents")}
        </Text>
        <EventList events={EMAIL_WEBHOOK_UNUSED_EVENTS} />
      </Flex>
      </Flex>
    </Panel>
  );
}
