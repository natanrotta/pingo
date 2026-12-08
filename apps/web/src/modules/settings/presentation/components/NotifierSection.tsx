import { useEffect, useState } from "react";
import { Box, Button, Flex, Skeleton, Stack, Text } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import { ConfirmDialog } from "@/shared/components/ui/ConfirmDialog";
import { StatusBadge } from "@/shared/components/ui/StatusBadge";
import { useConfirm } from "@/shared/hooks/useConfirm";
import { useNotify } from "@/shared/hooks/useNotify";
import { formatDateTime } from "@/shared/utils/date";
import { formatFullPhone } from "@/shared/utils/phone";
import {
  useAiNotifierPairing,
  useRemoveAiNotifier,
  type AiNotifier,
} from "@/modules/ai-actions";
import { QrPairingStep } from "@/modules/devices";
import { SettingsSection } from "@/modules/settings/presentation/components/SettingsSection";

interface NotifierSectionProps {
  notifier: AiNotifier | null;
}

const CONFIRM_ID = "notifier";

/**
 * WhatsApp de avisos: the number that only sends the agents' requests. It is
 * paired like a device (the same QR step) but is none: connected, it shows
 * its number; without one, the requests stay on the panel.
 */
export function NotifierSection({ notifier }: NotifierSectionProps) {
  const { t } = useTranslation("settings");
  const { showInfo, showSuccess } = useNotify();
  const [isPairing, setIsPairing] = useState(false);
  const pairing = useAiNotifierPairing(isPairing);
  const remove = useRemoveAiNotifier();
  const removal = useConfirm();

  const isConnected = notifier?.status === "CONNECTED";
  const number = notifier?.number ? formatFullPhone(notifier.number) : null;
  const hasPaired = isPairing && pairing.state === "connected";

  // The phone read the code: the pairing closes once the settings say so too,
  // so the number never flashes as not connected in between.
  useEffect(() => {
    if (!hasPaired || !isConnected) return;
    setIsPairing(false);
    showSuccess(t("approvals.notifier.connectedToast"));
  }, [hasPaired, isConnected, showSuccess, t]);

  const handleRemove = () =>
    removal.confirm(() =>
      remove.mutate(undefined, {
        onSuccess: () => showInfo(t("approvals.notifier.removedToast")),
      }),
    );

  return (
    <SettingsSection
      title={t("approvals.notifier.title")}
      description={t("approvals.notifier.description")}
    >
      <Box
        borderWidth="1px"
        borderColor="border.subtle"
        borderRadius="xl"
        p="4"
        data-cy="approvals-notifier"
      >
        {hasPaired ? (
          <Stack gap="2" aria-hidden data-cy="approvals-notifier-skeleton">
            <Skeleton h="4" w="40%" />
            <Skeleton h="3" w="60%" />
          </Stack>
        ) : isPairing ? (
          <Stack gap="4">
            <Text textStyle="label" color="text.primary">
              {t("approvals.notifier.pairTitle")}
            </Text>
            <QrPairingStep
              state={pairing.state}
              qrDataUrl={pairing.qrDataUrl}
              hint={t("approvals.notifier.pairHint")}
              onRetry={pairing.retry}
            />
            <Flex gap="2" wrap="wrap">
              <Button
                size="sm"
                disabled={pairing.state !== "waiting"}
                onClick={pairing.checkNow}
              >
                {t("approvals.notifier.scanned")}
              </Button>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => setIsPairing(false)}
              >
                {t("approvals.cancel")}
              </Button>
            </Flex>
          </Stack>
        ) : number ? (
          <Flex align="center" gap="3" wrap="wrap">
            <Stack gap="0.5" flex="1" minW="0">
              <Flex align="center" gap="2" wrap="wrap">
                <Text fontSize="sm" fontWeight="500" textStyle="numeric">
                  {number}
                </Text>
                <StatusBadge
                  status={isConnected ? "success" : "error"}
                  label={t(
                    isConnected
                      ? "approvals.notifier.connected"
                      : "approvals.notifier.disconnected",
                  )}
                  isLive={isConnected}
                />
              </Flex>
              <Text fontSize="xs" color="text.muted">
                {isConnected
                  ? notifier?.connectedAt
                    ? t("approvals.notifier.since", {
                        date: formatDateTime(notifier.connectedAt),
                      })
                    : null
                  : t("approvals.notifier.disconnectedHint")}
              </Text>
            </Stack>
            {isConnected ? null : (
              <Button size="sm" onClick={() => setIsPairing(true)}>
                {t("approvals.notifier.reconnect")}
              </Button>
            )}
            <Button
              size="sm"
              variant="ghost"
              loading={remove.isPending}
              onClick={() => removal.requestConfirm(CONFIRM_ID)}
            >
              {t("approvals.notifier.disconnect")}
            </Button>
          </Flex>
        ) : (
          <Flex align="center" gap="3" wrap="wrap">
            <Text flex="1" minW="0" fontSize="sm" color="text.secondary">
              {t("approvals.notifier.none")}
            </Text>
            <Button size="sm" onClick={() => setIsPairing(true)}>
              {t("approvals.notifier.connect")}
            </Button>
          </Flex>
        )}
      </Box>
      <ConfirmDialog
        isOpen={removal.isOpen}
        onClose={removal.cancel}
        onConfirm={handleRemove}
        title={t("approvals.notifier.confirmTitle")}
        description={t("approvals.notifier.confirmDescription")}
        confirmLabel={t("approvals.notifier.disconnect")}
      />
    </SettingsSection>
  );
}
