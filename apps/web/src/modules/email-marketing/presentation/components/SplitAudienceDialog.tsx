import { useState } from "react";
import { Flex, Text } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import { AppModal } from "@/shared/components/ui/AppModal";
import { useNotify } from "@/shared/hooks/useNotify";
import { EmailAudiencePicker } from "@/modules/email-marketing/presentation/components/EmailAudiencePicker";
import { useSplitEmailAbTest } from "@/modules/email-marketing/presentation/hooks/useEmailCampaigns";
import {
  emptyWizard,
  toAudience,
} from "@/modules/email-marketing/presentation/utils/campaignWizard";
import { defaultSchedule } from "@/modules/email-marketing/presentation/utils/scheduleInput";

/** "Dividir este público entre as variações": an audience drawn at random,
 *  in equal parts, among the test's draft variations. */
export function SplitAudienceDialog({
  abTestId,
  onClose,
}: {
  abTestId: string;
  onClose: () => void;
}) {
  const { t } = useTranslation("emailMarketing");
  const { showSuccess } = useNotify();
  const split = useSplitEmailAbTest();
  const [audience, setAudience] = useState(
    () => emptyWizard(defaultSchedule()).audience,
  );

  const submit = () =>
    split.mutate(
      { id: abTestId, audience: toAudience(audience) },
      {
        onSuccess: (result) => {
          showSuccess(
            t("split.done", {
              parts: result.variations
                .map((v) => `${v.label}: ${v.recipients}`)
                .join(" · "),
            }),
          );
          onClose();
        },
      },
    );

  return (
    <AppModal
      isOpen
      onClose={onClose}
      title={t("split.title")}
      primaryActionLabel={t("split.confirm")}
      onPrimaryAction={submit}
      isPrimaryLoading={split.isPending}
      isPrimaryDisabled={
        audience.mode === "contacts" && audience.contactIds.length === 0
      }
      size="lg"
    >
      <Flex direction="column" gap="3">
        <Text fontSize="sm" color="text.secondary">
          {t("split.description")}
        </Text>
        <EmailAudiencePicker value={audience} onChange={setAudience} abTestId={null} />
      </Flex>
    </AppModal>
  );
}
