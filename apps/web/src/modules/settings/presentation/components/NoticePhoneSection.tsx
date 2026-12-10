import { Box, Button, Flex, Stack, Text } from "@chakra-ui/react";
import { AI_NOTICE_CODE_LENGTH } from "@pingo/shared-types";
import { useTranslation } from "react-i18next";
import { FormField } from "@/shared/components/forms/FormField";
import { Notice } from "@/shared/components/ui/Notice";
import { StatusBadge } from "@/shared/components/ui/StatusBadge";
import { useNotify } from "@/shared/hooks/useNotify";
import { formatFullPhone } from "@/shared/utils/phone";
import type { AiNoticeSettings } from "@/modules/ai-actions";
import { SettingsSection } from "@/modules/settings/presentation/components/SettingsSection";
import { useNoticePhoneFlow } from "@/modules/settings/presentation/hooks/useNoticePhoneFlow";

interface NoticePhoneSectionProps {
  settings: AiNoticeSettings;
}

/**
 * Seu número: where the requests arrive and are answered. It is the user's
 * only after a code sent by the notifier is confirmed, so the code needs the
 * notifier connected.
 */
export function NoticePhoneSection({ settings }: NoticePhoneSectionProps) {
  const { t } = useTranslation("settings");
  const { showSuccess } = useNotify();
  const flow = useNoticePhoneFlow(settings);
  const { notifier, phone } = settings;
  const isNotifierConnected = notifier?.status === "CONNECTED";
  const notifierNumber =
    isNotifierConnected && notifier.number
      ? formatFullPhone(notifier.number)
      : null;

  return (
    <SettingsSection
      title={t("approvals.phone.title")}
      description={t("approvals.phone.description")}
    >
      <Box
        borderWidth="1px"
        borderColor="border.subtle"
        borderRadius="xl"
        p="4"
        data-cy="approvals-phone"
      >
        {phone && !flow.isEditing ? (
          <Flex align="center" gap="3" wrap="wrap">
            <Stack gap="0.5" flex="1" minW="0">
              <Flex align="center" gap="2" wrap="wrap">
                <Text fontSize="sm" fontWeight="500" textStyle="numeric">
                  {formatFullPhone(phone)}
                </Text>
                <StatusBadge
                  status="success"
                  label={t("approvals.phone.verified")}
                />
              </Flex>
              <Text fontSize="xs" color="text.muted">
                {notifierNumber
                  ? t("approvals.phone.receivesFrom", {
                      number: notifierNumber,
                    })
                  : t("approvals.phone.noNotifier")}
              </Text>
            </Stack>
            <Button size="sm" variant="ghost" onClick={flow.startChange}>
              {t("approvals.phone.change")}
            </Button>
          </Flex>
        ) : (
          <Stack gap="3">
            {isNotifierConnected ? null : (
              <Notice tone="info">{t("approvals.phone.needsNotifier")}</Notice>
            )}
            <Flex gap="2" align="flex-end" wrap="wrap" maxW="560px">
              <Box flex="1" minW="200px">
                <FormField
                  label={t("approvals.phone.numberLabel")}
                  value={flow.draft}
                  onChange={flow.changeDraft}
                  inputMode="tel"
                  autoComplete="tel"
                  placeholder={t("approvals.phone.numberPlaceholder")}
                  data-cy="approvals-phone-number"
                />
              </Box>
              <Button
                size="sm"
                variant={flow.hasCodeStep ? "outline" : "solid"}
                disabled={!flow.hasValidDraft || !isNotifierConnected}
                loading={flow.isSending}
                onClick={() =>
                  flow.send(() => showSuccess(t("approvals.phone.codeSent")))
                }
              >
                {t(
                  flow.hasCodeStep
                    ? "approvals.phone.resendCode"
                    : "approvals.phone.sendCode",
                )}
              </Button>
              {flow.canCancel ? (
                <Button size="sm" variant="ghost" onClick={flow.cancel}>
                  {t("approvals.cancel")}
                </Button>
              ) : null}
            </Flex>
            {flow.hasCodeStep ? (
              <Flex gap="2" align="flex-end" wrap="wrap">
                <Box w="200px">
                  <FormField
                    label={t("approvals.phone.codeLabel")}
                    value={flow.code}
                    onChange={flow.changeCode}
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    maxLength={AI_NOTICE_CODE_LENGTH}
                    placeholder={"0".repeat(AI_NOTICE_CODE_LENGTH)}
                    textStyle="mono"
                    letterSpacing="0.3em"
                    helperText={t("approvals.phone.codeHelper")}
                    data-cy="approvals-phone-code"
                  />
                </Box>
                <Button
                  size="sm"
                  mb="6"
                  disabled={!flow.hasFullCode}
                  loading={flow.isConfirming}
                  onClick={() =>
                    flow.confirm(() =>
                      showSuccess(t("approvals.phone.verifiedToast")),
                    )
                  }
                >
                  {t("approvals.phone.confirm")}
                </Button>
              </Flex>
            ) : null}
          </Stack>
        )}
      </Box>
    </SettingsSection>
  );
}
