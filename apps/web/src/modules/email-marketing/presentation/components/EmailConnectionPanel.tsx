import { useState } from "react";
import { Box, Button, Flex, SimpleGrid, Text } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import { FiMail } from "@/shared/components/icons";
import { SectionCardSkeleton } from "@/shared/components/skeletons/SectionCardSkeleton";
import { ConfirmDialog } from "@/shared/components/ui/ConfirmDialog";
import { InfoRow } from "@/shared/components/ui/InfoRow";
import { Notice } from "@/shared/components/ui/Notice";
import { Panel } from "@/shared/components/ui/Panel";
import { StatusBadge } from "@/shared/components/ui/StatusBadge";
import { useNotify } from "@/shared/hooks/useNotify";
import { formatCreatedDate, formatDateTime } from "@/shared/utils/date";
import type { EmailConnection } from "@/modules/email-marketing/domain/entities/EmailMarketing";
import { EmailConnectionForm } from "@/modules/email-marketing/presentation/components/EmailConnectionForm";
import { EmailSenderForm } from "@/modules/email-marketing/presentation/components/EmailSenderForm";
import { EmailTrackingCard } from "@/modules/email-marketing/presentation/components/EmailTrackingCard";
import { EmailWebhookCard } from "@/modules/email-marketing/presentation/components/EmailWebhookCard";
import { formatRate } from "@/modules/email-marketing/presentation/utils/campaignMetrics";
import {
  useDisconnectEmail,
  useEmailConnection,
  useTestEmailConnection,
} from "@/modules/email-marketing/presentation/hooks/useEmailConnection";
import { maskedKey } from "@/modules/email-marketing/presentation/utils/connectionForm";

/** Conexão: the account's MillionSend key and sender. */
export function EmailConnectionPanel() {
  const { t } = useTranslation("emailMarketing");
  const { data: connection, isPending } = useEmailConnection();

  if (isPending) return <SectionCardSkeleton lines={5} />;

  if (!connection) {
    return (
      <Panel
        title={t("connection.title")}
        description={t("connection.description")}
        icon={<FiMail />}
      >
        <Box px="5" py="5">
          <EmailConnectionForm />
        </Box>
      </Panel>
    );
  }
  return <ConnectedPanel connection={connection} />;
}

function ConnectedPanel({ connection }: { connection: EmailConnection }) {
  const { t } = useTranslation("emailMarketing");
  const { showSuccess } = useNotify();
  const [isReplacing, setIsReplacing] = useState(false);
  const [isConfirming, setIsConfirming] = useState(false);
  const test = useTestEmailConnection();
  const disconnect = useDisconnectEmail();
  const isInvalid = connection.status === "INVALID";
  const isPaused = connection.status === "PAUSED";
  // A pause MillionSend lifted is not news once "Testar conexão" resumed.
  const alert = connection.deliverabilityAlert;

  const handleTest = () =>
    test.mutate(undefined, {
      onSuccess: (check) =>
        showSuccess(
          t("connection.testOk", {
            sent: check.sentToday,
            count: check.dailyLimit,
          }),
        ),
    });

  return (
    <Panel
      title={t("connection.title")}
      description={t("connection.connectedDescription")}
      icon={<FiMail />}
      actions={
        <StatusBadge
          status={isInvalid ? "error" : isPaused ? "warning" : "success"}
          label={t(`connection.status.${connection.status}`)}
        />
      }
    >
      <Flex direction="column" gap="4" px="5" py="5">
        {isInvalid && !isReplacing ? (
          <Notice
            tone="error"
            title={t("connection.invalidTitle")}
            action={
              <Button size="xs" variant="outline" onClick={() => setIsReplacing(true)}>
                {t("connection.replace")}
              </Button>
            }
          >
            {t("connection.invalidDescription")}
          </Notice>
        ) : null}

        {isPaused ? (
          <Notice tone="warning" title={t("connection.pausedTitle")}>
            {t("connection.pausedDescription", {
              reason: connection.pausedReason
                ? t(`connection.pausedReasons.${connection.pausedReason}`, {
                    defaultValue: connection.pausedReason,
                  })
                : "—",
            })}
          </Notice>
        ) : null}

        {alert && (alert.kind === "warning" || isPaused) ? (
          <Notice
            tone={alert.kind === "paused" ? "error" : "warning"}
            title={t(`connection.deliverability.${alert.kind}Title`)}
          >
            {t("connection.deliverability.description", {
              metric: t(`connection.deliverability.metrics.${alert.metric}`, {
                defaultValue: alert.metric,
              }),
              rate: formatRate(alert.rate),
              limit: formatRate(alert.limit),
              date: formatDateTime(alert.at),
            })}
          </Notice>
        ) : null}

        {!isInvalid && !isReplacing && !connection.domainVerifiedAt ? (
          <Notice tone="warning" title={t("connection.domainUnverifiedTitle")}>
            {t("connection.domainUnverifiedDescription")}
          </Notice>
        ) : null}

        {isReplacing ? (
          <EmailConnectionForm
            current={connection}
            onCancel={() => setIsReplacing(false)}
            onSaved={() => setIsReplacing(false)}
          />
        ) : (
          <>
            <SimpleGrid columns={{ base: 1, md: 3 }} gap="3.5">
              <InfoRow
                label={t("connection.apiKey")}
                value={maskedKey(connection.apiKeyLast4)}
                isMono
                action={
                  <Button
                    size="2xs"
                    variant="ghost"
                    onClick={() => setIsReplacing(true)}
                    data-cy="email-replace-key"
                  >
                    {t("connection.replace")}
                  </Button>
                }
              />
              <InfoRow
                label={t("connection.domain")}
                value={
                  connection.domainVerifiedAt
                    ? t("connection.domainVerified", {
                        domain: connection.domain,
                        date: formatCreatedDate(connection.domainVerifiedAt),
                      })
                    : t("connection.domainNotVerifiedValue", {
                        domain: connection.domain,
                      })
                }
              />
              <InfoRow
                label={t("connection.dailyLimit")}
                value={t("connection.dailyLimitValue", {
                  count: connection.dailyLimit,
                })}
              />
            </SimpleGrid>
            <Box>
              <Text as="h3" textStyle="sectionTitle" color="text.primary" mb="3">
                {t("connection.sender")}
              </Text>
              <EmailSenderForm key={connection.updatedAt} connection={connection} />
            </Box>
            <Box pt="4" borderTopWidth="1px" borderColor="border.subtle">
              <EmailWebhookCard webhook={connection.webhook} />
            </Box>
            <Box pt="4" borderTopWidth="1px" borderColor="border.subtle">
              <EmailTrackingCard />
            </Box>
          </>
        )}

        <Flex
          justify="space-between"
          gap="2"
          pt="4"
          borderTopWidth="1px"
          borderColor="border.subtle"
          wrap="wrap"
        >
          <Button
            size="sm"
            variant="ghost"
            colorPalette="red"
            onClick={() => setIsConfirming(true)}
            data-cy="email-disconnect"
          >
            {t("connection.disconnect")}
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={handleTest}
            loading={test.isPending}
            data-cy="email-test-connection"
          >
            {t("connection.test")}
          </Button>
        </Flex>
      </Flex>
      <ConfirmDialog
        isOpen={isConfirming}
        onClose={() => setIsConfirming(false)}
        onConfirm={() =>
          disconnect.mutate(undefined, {
            onSettled: () => setIsConfirming(false),
          })
        }
        title={t("connection.disconnectTitle")}
        description={t("connection.disconnectDescription")}
        confirmLabel={t("connection.disconnect")}
        isLoading={disconnect.isPending}
        isDanger
      />
    </Panel>
  );
}
