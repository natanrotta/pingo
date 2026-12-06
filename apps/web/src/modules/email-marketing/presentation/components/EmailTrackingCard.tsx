import { Box, Button, chakra, Flex, Text } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import { CopyButton } from "@/shared/components/ui/CopyButton";
import { Notice } from "@/shared/components/ui/Notice";
import { Panel } from "@/shared/components/ui/Panel";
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

  const recordTone: StatusTone =
    tracking?.record?.status === "verified"
      ? "success"
      : tracking?.record?.status === "failed"
        ? "error"
        : "warning";

  return (
    <Panel
      title={t("connection.tracking.title")}
      description={t("connection.tracking.description")}
      data-cy="email-tracking-card"
      actions={
        tracking && state ? (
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
        ) : undefined
      }
    >
      <Flex direction="column" gap="3" px="5" py="5">
        {query.isError ? (
          <Notice tone="error">{t("connection.tracking.loadError")}</Notice>
        ) : null}

        {tracking?.record && state !== "inactive" ? (
          <>
            <Text fontSize="xs" color="text.secondary">
              {t("connection.tracking.record", { domain: tracking.domain })}
            </Text>
            <Box overflowX="auto" borderWidth="1px" borderColor="border.subtle" borderRadius="lg">
              <chakra.table w="full" fontSize="sm" data-cy="email-tracking-dns">
                <chakra.thead bg="bg.sunken">
                  <chakra.tr>
                    {(["name", "type", "value", "recordStatusLabel"] as const).map((key) => (
                      <chakra.th
                        key={key}
                        textAlign="left"
                        px="3"
                        py="2"
                        fontSize="xs"
                        fontWeight="500"
                        color="text.muted"
                      >
                        {t(`connection.tracking.${key}`)}
                      </chakra.th>
                    ))}
                  </chakra.tr>
                </chakra.thead>
                <chakra.tbody>
                  <chakra.tr borderTopWidth="1px" borderColor="border.subtle">
                    <chakra.td px="3" py="2">
                      <Flex align="center" gap="1" textStyle="mono" fontSize="xs">
                        {tracking.record.name}
                        <CopyButton
                          value={tracking.record.name}
                          ariaLabel={t("connection.tracking.copyName")}
                          size="2xs"
                          variant="ghost"
                        />
                      </Flex>
                    </chakra.td>
                    <chakra.td px="3" py="2" textStyle="mono" fontSize="xs">
                      {tracking.record.type}
                    </chakra.td>
                    <chakra.td px="3" py="2">
                      <Flex align="center" gap="1" textStyle="mono" fontSize="xs">
                        {tracking.record.value}
                        <CopyButton
                          value={tracking.record.value}
                          ariaLabel={t("connection.tracking.copyValue")}
                          size="2xs"
                          variant="ghost"
                        />
                      </Flex>
                    </chakra.td>
                    <chakra.td px="3" py="2">
                      <StatusBadge
                        status={recordTone}
                        label={t(`connection.tracking.recordStatus.${tracking.record.status}`, {
                          defaultValue: tracking.record.status,
                        })}
                      />
                    </chakra.td>
                  </chakra.tr>
                </chakra.tbody>
              </chakra.table>
            </Box>
          </>
        ) : null}
        {!tracking?.record || state === "inactive" ? (
          <Text fontSize="sm" color="text.muted">
            {t("connection.tracking.inactiveHelp")}
          </Text>
        ) : null}
      </Flex>
    </Panel>
  );
}
