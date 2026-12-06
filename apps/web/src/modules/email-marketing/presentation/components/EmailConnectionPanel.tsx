import { useState, type FormEvent } from "react";
import { Box, Button, chakra, Flex, SimpleGrid, Stack, Text } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import { FormField } from "@/shared/components/forms/FormField";
import { FiMail } from "@/shared/components/icons";
import { SectionCardSkeleton } from "@/shared/components/skeletons/SectionCardSkeleton";
import { ConfirmDialog } from "@/shared/components/ui/ConfirmDialog";
import { InfoRow } from "@/shared/components/ui/InfoRow";
import { Notice } from "@/shared/components/ui/Notice";
import { Panel } from "@/shared/components/ui/Panel";
import { ProgressBar } from "@/shared/components/ui/ProgressBar";
import { StatusBadge } from "@/shared/components/ui/StatusBadge";
import { useNotify } from "@/shared/hooks/useNotify";
import { formatCreatedDate, formatDateTime } from "@/shared/utils/date";
import type { EmailConnection } from "@/modules/email-marketing/domain/entities/EmailMarketing";
import { EmailConnectionForm } from "@/modules/email-marketing/presentation/components/EmailConnectionForm";
import { EmailSenderForm } from "@/modules/email-marketing/presentation/components/EmailSenderForm";
import { EmailTrackingCard } from "@/modules/email-marketing/presentation/components/EmailTrackingCard";
import { EmailWebhookCard } from "@/modules/email-marketing/presentation/components/EmailWebhookCard";
import { formatRate } from "@/modules/email-marketing/presentation/utils/campaignMetrics";
import { useEmailQuota } from "@/modules/email-marketing/presentation/hooks/useEmailCampaigns";
import {
  useDisconnectEmail,
  useEmailConnection,
  useTestEmailConnection,
  useUpdateEmailSender,
} from "@/modules/email-marketing/presentation/hooks/useEmailConnection";
import {
  dailyLimitFailure,
  maskedKey,
} from "@/modules/email-marketing/presentation/utils/connectionForm";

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
    <Stack gap="4" data-cy="email-connection">
      <Panel
        title={t("connection.provider")}
        description={t("connection.connectedDescription")}
        icon={<FiMail />}
        actions={
          <Flex align="center" gap="2">
            <StatusBadge
              status={isInvalid ? "error" : isPaused ? "warning" : "success"}
              label={t(`connection.status.${connection.status}`)}
            />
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
              <SimpleGrid columns={{ base: 1, md: 2 }} gap="3.5">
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
                  action={
                    <StatusBadge
                      status={connection.domainVerifiedAt ? "success" : "warning"}
                      label={
                        connection.domainVerifiedAt
                          ? t("connection.verified")
                          : t("connection.notVerified")
                      }
                    />
                  }
                />
              </SimpleGrid>
              <SimpleGrid columns={{ base: 1, md: 2 }} gap="3.5">
                <QuotaToday />
                <DailyLimitField key={connection.dailyLimit} connection={connection} />
              </SimpleGrid>
            </>
          )}
        </Flex>
      </Panel>

      {isReplacing ? null : (
        <>
          <EmailSenderForm key={connection.updatedAt} connection={connection} />
          <EmailWebhookCard webhook={connection.webhook} />
          <EmailTrackingCard />
        </>
      )}

      <Panel
        title={t("connection.dangerTitle")}
        borderColor="status.error.border"
        data-cy="email-danger-zone"
      >
        <Flex align="center" justify="space-between" gap="3" px="5" py="4" wrap="wrap">
          <Text fontSize="sm" color="text.secondary" flex="1" minW="220px">
            {t("connection.dangerDescription")}
          </Text>
          <Button
            size="sm"
            variant="outline"
            colorPalette="red"
            onClick={() => setIsConfirming(true)}
            data-cy="email-disconnect"
          >
            {t("connection.disconnect")}
          </Button>
        </Flex>
      </Panel>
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
        confirmLabel={t("connection.disconnectConfirm")}
        isLoading={disconnect.isPending}
        isDanger
      />
    </Stack>
  );
}

/** "Cota de hoje": what the campaigns sent in the UTC day, of the limit. */
function QuotaToday() {
  const { t } = useTranslation("emailMarketing");
  const { data: quota } = useEmailQuota();
  const sent = quota?.sentToday ?? 0;
  const limit = quota?.dailyLimit ?? 0;
  return (
    <Stack
      gap="2"
      px="3"
      py="2.5"
      bg="bg.sunken"
      borderWidth="1px"
      borderColor="border.subtle"
      borderRadius="lg"
      data-cy="email-connection-quota"
    >
      <Flex justify="space-between" gap="2">
        <Text fontSize="xs" color="text.muted">
          {t("quota.label")}
        </Text>
        <Text fontSize="xs" color="text.muted">
          {t("connection.quotaLeft", { count: quota?.remaining ?? 0 })}
        </Text>
      </Flex>
      <Text fontSize="sm" fontWeight="600" fontVariantNumeric="tabular-nums">
        {t("connection.quotaOf", { sent, limit })}
      </Text>
      <ProgressBar
        value={limit === 0 ? 1 : sent / limit}
        ariaLabel={t("quota.label")}
        tone="success"
      />
    </Stack>
  );
}

/** "Limite por dia": the sends a day Pingo makes, 1 to the plan's quota. */
function DailyLimitField({ connection }: { connection: EmailConnection }) {
  const { t } = useTranslation("emailMarketing");
  const { t: tc } = useTranslation("common");
  const { showSuccess, showError } = useNotify();
  const update = useUpdateEmailSender();
  const [value, setValue] = useState(String(connection.dailyLimit));
  const [error, setError] = useState<string | undefined>();
  const max = connection.planDailyLimit;
  const number = Number(value);
  const isDirty = value.trim() !== String(connection.dailyLimit);

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (!isDirty || update.isPending) return;
    if (!Number.isInteger(number) || number < 1 || number > max) {
      setError(t("connection.dailyLimitRange", { max }));
      return;
    }
    update.mutate(
      { dailyLimit: number },
      {
        onSuccess: () => showSuccess(t("connection.dailyLimitSaved")),
        onError: (failure) => {
          const refused = dailyLimitFailure(failure);
          if (!refused) showError(failure);
          else if ("message" in refused) setError(refused.message);
          else setError(t("connection.dailyLimitRange", { max: refused.max || max }));
        },
      },
    );
  };

  return (
    <chakra.form onSubmit={handleSubmit} noValidate data-cy="email-daily-limit-form">
      <Flex align="flex-end" gap="2">
        <Box flex="1">
          <FormField
            type="number"
            label={t("connection.dailyLimit")}
            value={value}
            onChange={(next) => {
              setValue(next);
              setError(undefined);
            }}
            error={error}
            helperText={t("connection.dailyLimitHelper", { max })}
            min={1}
            max={max}
            data-cy="email-daily-limit"
          />
        </Box>
        {isDirty ? (
          <Button
            type="submit"
            size="sm"
            mb="6"
            loading={update.isPending}
            data-cy="email-daily-limit-save"
          >
            {tc("actions.save")}
          </Button>
        ) : null}
      </Flex>
    </chakra.form>
  );
}
