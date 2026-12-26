import { Box } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import { SwitchRow } from "@/shared/components/forms/SwitchRow";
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
          <Box
            key={key}
            py="3"
            borderTopWidth={index === 0 ? 0 : "1px"}
            borderColor="border.subtle"
          >
            <SwitchRow
              isFlush
              label={t(`approvals.toggles.${key}.label`)}
              hint={t(`approvals.toggles.${key}.description`)}
              checked={settings[key]}
              isDisabled={!hasPhone || update.isPending}
              onChange={(checked) => update.mutate({ [key]: checked })}
              dataCy={`approvals-toggle-${key}`}
            />
          </Box>
        ))}
      </Box>
    </SettingsSection>
  );
}
