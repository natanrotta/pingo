import { Box, Button, Flex, Grid, Stack, Text } from "@chakra-ui/react";
import {
  AI_NOTICE_BODY_MAX,
  AI_NOTICE_VARIABLES,
  AI_NOTICE_WORD_MAX,
} from "@pingo/shared-types";
import { useTranslation } from "react-i18next";
import { FormField } from "@/shared/components/forms/FormField";
import { TextAreaField } from "@/shared/components/forms/TextAreaField";
import { SaveButton } from "@/shared/components/ui/SaveButton";
import { useNotify } from "@/shared/hooks/useNotify";
import type { AiNoticeSettings } from "@/modules/ai-actions";
import { NoticePreview } from "@/modules/settings/presentation/components/NoticePreview";
import { SettingsSection } from "@/modules/settings/presentation/components/SettingsSection";
import { useNoticeMessageForm } from "@/modules/settings/presentation/hooks/useNoticeMessageForm";
import { noticeToken } from "@/modules/settings/presentation/utils/noticeMessage";

interface NoticeMessageSectionProps {
  settings: AiNoticeSettings;
}

/**
 * Mensagem de aprovação: the text Pingo writes with the action's data (the
 * agent never writes it), the two words that answer it, and how each notice
 * would arrive. Without what is asked and the two answers in the text, it
 * cannot be saved.
 */
export function NoticeMessageSection({ settings }: NoticeMessageSectionProps) {
  const { t } = useTranslation("settings");
  const { showSuccess } = useNotify();
  const form = useNoticeMessageForm(settings);
  const { draft, missing } = form;

  const missingText =
    missing.length > 0
      ? t("approvals.message.missing", {
          variables: missing.map(noticeToken).join(", "),
        })
      : undefined;

  return (
    <SettingsSection
      title={t("approvals.message.title")}
      description={t("approvals.message.description")}
      actions={
        form.isDefault ? null : (
          <Button
            size="xs"
            variant="outline"
            disabled={form.isSaving}
            onClick={() =>
              form.restore(() => showSuccess(t("approvals.message.restored")))
            }
          >
            {t("approvals.message.restore")}
          </Button>
        )
      }
      isLast
      layout="stacked"
    >
      {/* The message on the left, the preview of it on the right. */}
      <Grid
        templateColumns={{
          base: "1fr",
          lg: "minmax(0, 1.15fr) minmax(320px, 0.85fr)",
        }}
        gap={{ base: 6, lg: 10 }}
        alignItems="start"
      >
        <Stack gap="4" minW="0">
          <Stack gap="2">
            <TextAreaField
              label={t("approvals.message.bodyLabel")}
              value={draft.body}
              onChange={form.setBody}
              error={missingText}
              helperText={t("approvals.message.bodyHelper")}
              rows={14}
              maxLength={AI_NOTICE_BODY_MAX}
              fontSize="sm"
              data-cy="approvals-message-body"
            />
            <Flex
              gap="1.5"
              wrap="wrap"
              role="group"
              aria-label={t("approvals.message.variablesLabel")}
            >
              {AI_NOTICE_VARIABLES.map((variable) => (
                <Button
                  key={variable}
                  size="xs"
                  variant="outline"
                  textStyle="mono"
                  title={t(`approvals.message.variables.${variable}`)}
                  onClick={() => form.addVariable(variable)}
                >
                  {noticeToken(variable)}
                </Button>
              ))}
            </Flex>
          </Stack>
          <Grid templateColumns="1fr 1fr" gap="3">
            <FormField
              label={t("approvals.message.yesLabel")}
              value={draft.yesWord}
              onChange={form.setYesWord}
              maxLength={AI_NOTICE_WORD_MAX}
              textStyle="mono"
            />
            <FormField
              label={t("approvals.message.noLabel")}
              value={draft.noWord}
              onChange={form.setNoWord}
              maxLength={AI_NOTICE_WORD_MAX}
              textStyle="mono"
            />
          </Grid>
          <Text fontSize="xs" color="text.muted">
            {t("approvals.message.wordsHelper")}
          </Text>
          <Box>
            <SaveButton
              isDirty={form.canSave}
              isSaving={form.isSaving}
              onClick={() =>
                form.save(() => showSuccess(t("approvals.message.saved")))
              }
            />
          </Box>
        </Stack>
        <NoticePreview
          draft={draft}
          isSendable={missing.length === 0}
          senderNumber={
            settings.notifier?.status === "CONNECTED"
              ? settings.notifier.number
              : null
          }
        />
      </Grid>
    </SettingsSection>
  );
}
