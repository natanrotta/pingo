import { Box, Button, Skeleton, Stack } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import { Notice } from "@/shared/components/ui/Notice";
import { Panel } from "@/shared/components/ui/Panel";
import { useAiNoticeSettings } from "@/modules/ai-actions";
import { NoticeMessageSection } from "@/modules/settings/presentation/components/NoticeMessageSection";
import { NoticePhoneSection } from "@/modules/settings/presentation/components/NoticePhoneSection";
import { NoticeTogglesSection } from "@/modules/settings/presentation/components/NoticeTogglesSection";
import { NotifierSection } from "@/modules/settings/presentation/components/NotifierSection";

const SKELETON_SECTIONS = [0, 1, 2] as const;

/**
 * Aprovações: the agents' requests on WhatsApp. The number that sends them,
 * the user's number that answers, what is worth a notice, and the approval
 * message. The agents themselves are in Ações da IA.
 */
export function ApprovalsPanel() {
  const { t } = useTranslation("settings");
  const query = useAiNoticeSettings();
  const settings = query.data;

  return (
    <Panel
      title={t("approvals.title")}
      description={t("approvals.description")}
    >
      {settings ? (
        <>
          <NotifierSection notifier={settings.notifier} />
          <NoticePhoneSection settings={settings} />
          <NoticeTogglesSection settings={settings} />
          <NoticeMessageSection settings={settings} />
        </>
      ) : query.isError ? (
        <Box p="5">
          <Notice
            tone="error"
            title={t("approvals.loadError.title")}
            action={
              <Button
                size="sm"
                variant="outline"
                onClick={() => void query.refetch()}
              >
                {t("approvals.loadError.retry")}
              </Button>
            }
          >
            {t("approvals.loadError.description")}
          </Notice>
        </Box>
      ) : (
        <Stack gap="0" aria-hidden data-cy="approvals-skeleton">
          {SKELETON_SECTIONS.map((section) => (
            <Stack
              key={section}
              gap="3"
              px="5"
              py="5"
              borderTopWidth={section === 0 ? 0 : "1px"}
              borderColor="border.subtle"
            >
              <Skeleton h="4" w="30%" />
              <Skeleton h="3" w="55%" />
              <Skeleton h="14" borderRadius="xl" />
            </Stack>
          ))}
        </Stack>
      )}
    </Panel>
  );
}
