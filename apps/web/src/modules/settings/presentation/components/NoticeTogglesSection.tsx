import { Box, Flex, Stack, Text } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import { Switch } from "@/components/ui/switch";
import {
  useUpdateAiNoticeSettings,
  type AiNoticeSettings,
} from "@/modules/ai-actions";
import { SettingsSection } from "@/modules/settings/presentation/components/SettingsSection";

const TOGGLES = ["approvalsOn", "handoffsOn"] as const;

interface NoticeTogglesSectionProps {
  settings: AiNoticeSettings;
}

/** O que chega: what is worth a notice on WhatsApp. Nothing can be chosen
 *  before there is a verified number to receive it. Each change is saved. */
export function NoticeTogglesSection({ settings }: NoticeTogglesSectionProps) {
  const { t } = useTranslation("settings");
  const update = useUpdateAiNoticeSettings();
  const hasPhone = settings.phone !== null;

  return (
    <SettingsSection
      title={t("approvals.toggles.title")}
      description={t(
        hasPhone
          ? "approvals.toggles.description"
          : "approvals.toggles.needsPhone",
      )}
    >
      <Box
        borderWidth="1px"
        borderColor="border.subtle"
        borderRadius="xl"
        px="4"
        py="1"
      >
        {TOGGLES.map((key, index) => (
          <Flex
            key={key}
            align="center"
            gap="3"
            py="3"
            borderTopWidth={index === 0 ? 0 : "1px"}
            borderColor="border.subtle"
          >
            <Stack gap="0.5" flex="1" minW="0">
              <Text fontSize="sm" fontWeight="500" color="text.primary">
                {t(`approvals.toggles.${key}.label`)}
              </Text>
              <Text fontSize="xs" color="text.muted">
                {t(`approvals.toggles.${key}.description`)}
              </Text>
            </Stack>
            <Switch
              checked={settings[key]}
              disabled={!hasPhone || update.isPending}
              onCheckedChange={({ checked }) =>
                update.mutate({ [key]: checked })
              }
              inputProps={{ "aria-label": t(`approvals.toggles.${key}.label`) }}
              data-cy={`approvals-toggle-${key}`}
            />
          </Flex>
        ))}
      </Box>
    </SettingsSection>
  );
}
