import { Box, Button, Flex, SimpleGrid, Text } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import { CopyField } from "@/shared/components/ui/CopyField";
import { InfoRow } from "@/shared/components/ui/InfoRow";
import { Notice } from "@/shared/components/ui/Notice";
import { StatusBadge, type StatusTone } from "@/shared/components/ui/StatusBadge";
import { useNotify } from "@/shared/hooks/useNotify";
import type { EmailTracking } from "@/modules/email-marketing/domain/entities/EmailMarketing";
import {
  useEmailTracking,
  useEnableEmailTracking,
} from "@/modules/email-marketing/presentation/hooks/useEmailConnection";

type TrackingState = "active" | "pending" | "inactive";

const stateOf = (tracking: EmailTracking): TrackingState =>
  tracking.active
    ? "active"
    : tracking.openTracking && tracking.clickTracking
      ? "pending"
      : "inactive";

const TONES: Record<TrackingState, StatusTone> = {
  active: "success",
  pending: "warning",
  inactive: "neutral",
};

/** Aberturas e cliques: the domain's tracking at MillionSend. "Ativar" turns
 *  it on (`links` subdomain), the CNAME to create follows, "Verificar" reads
 *  it again. */
export function EmailTrackingCard() {
  const { t } = useTranslation("emailMarketing");
  const { showSuccess, showInfo } = useNotify();
  const query = useEmailTracking(true);
  const enable = useEnableEmailTracking();
  const tracking = query.data;

  const verify = async () => {
    const { data } = await query.refetch();
    if (!data) return;
    if (data.active) showSuccess(t("connection.tracking.verified"));
    else showInfo(t("connection.tracking.notYet"));
  };

  const state = tracking ? stateOf(tracking) : null;

  return (
    <Flex direction="column" gap="3" data-cy="email-tracking-card">
      <Flex align="center" justify="space-between" gap="3" wrap="wrap">
        <Box minW={0}>
          <Text as="h3" textStyle="sectionTitle" color="text.primary">
            {t("connection.tracking.title")}
          </Text>
          <Text fontSize="xs" color="text.muted">
            {t("connection.tracking.description")}
          </Text>
        </Box>
        {tracking && state ? (
          <Flex align="center" gap="2">
            <StatusBadge status={TONES[state]} label={t(`connection.tracking.${state}`)} />
            {state === "inactive" ? (
              <Button
                size="xs"
                loading={enable.isPending}
                onClick={() =>
                  enable.mutate(undefined, {
                    onSuccess: () => showSuccess(t("connection.tracking.enabled")),
                  })
                }
                data-cy="email-tracking-enable"
              >
                {t("connection.tracking.enable")}
              </Button>
            ) : null}
            {state === "pending" ? (
              <Button
                size="xs"
                variant="outline"
                loading={query.isFetching}
                onClick={() => void verify()}
                data-cy="email-tracking-verify"
              >
                {t("connection.tracking.verify")}
              </Button>
            ) : null}
          </Flex>
        ) : null}
      </Flex>

      {query.isError ? (
        <Notice tone="error">{t("connection.tracking.loadError")}</Notice>
      ) : null}

      {tracking?.record && state !== "inactive" ? (
        <Flex direction="column" gap="2">
          <Text fontSize="xs" color="text.secondary">
            {t("connection.tracking.record", { domain: tracking.domain })}
          </Text>
          <SimpleGrid columns={{ base: 1, md: 4 }} gap="3">
            <CopyField
              label={t("connection.tracking.name")}
              value={tracking.record.name}
              copyLabel={t("connection.tracking.copyName")}
            />
            <InfoRow
              label={t("connection.tracking.type")}
              value={tracking.record.type}
              isMono
            />
            <CopyField
              label={t("connection.tracking.value")}
              value={tracking.record.value}
              copyLabel={t("connection.tracking.copyValue")}
            />
            <InfoRow
              label={t("connection.tracking.recordStatusLabel")}
              value={t(`connection.tracking.recordStatus.${tracking.record.status}`, {
                defaultValue: tracking.record.status,
              })}
            />
          </SimpleGrid>
        </Flex>
      ) : null}
    </Flex>
  );
}
