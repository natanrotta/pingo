import { useState } from "react";
import { Box, Stack, Text } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import type { CustomFieldTemplateDetail } from "@/modules/custom-fields/domain/entities/CustomField";
import { useUsageText } from "@/modules/custom-fields/presentation/hooks/useUsageText";
import type { TemplateChange } from "@/modules/custom-fields/presentation/utils/templateDraft";
import { AppModal } from "@/shared/components/ui/AppModal";
import { Notice } from "@/shared/components/ui/Notice";
import { SegmentedControl } from "@/shared/components/ui/SegmentedControl";

type Scope = "new" | "all";

interface SaveScopeModalProps {
  template: CustomFieldTemplateDetail;
  changes: TemplateChange[];
  isSaving: boolean;
  onClose: () => void;
  onSave: (applyToLinked: boolean) => void;
}

/** A save of a template that records have: what changes, and whether it goes
 *  to them too. Mount one per opening. */
export function SaveScopeModal({
  template,
  changes,
  isSaving,
  onClose,
  onSave,
}: SaveScopeModalProps) {
  const { t } = useTranslation("customFields");
  const usage = useUsageText()(template);
  const [scope, setScope] = useState<Scope>("new");
  const textOf = ({ kind, name, from, answerCount = 0 }: TemplateChange) =>
    kind === "removed" && answerCount > 0
      ? t("scope.change.removedAnswered", { name, count: answerCount })
      : t(`scope.change.${kind}`, { name, from });

  return (
    <AppModal
      isOpen
      onClose={onClose}
      title={t("scope.title")}
      description={t("scope.description", { usage })}
      size="md"
      scrollBehavior="inside"
      isLocked={isSaving}
      primaryActionLabel={t("scope.confirm")}
      isPrimaryLoading={isSaving}
      onPrimaryAction={() => onSave(scope === "all")}
    >
      <Stack gap="5">
        <Stack gap="1.5">
          <Text textStyle="label" fontSize="sm">
            {t("scope.changes")}
          </Text>
          <Box
            as="ul"
            ps="5"
            listStyleType="disc"
            fontSize="sm"
            color="text.secondary"
            data-cy="custom-template-changes"
          >
            {changes.map((change, index) => (
              <Text as="li" key={index} overflowWrap="anywhere">
                {textOf(change)}
              </Text>
            ))}
          </Box>
        </Stack>
        <SegmentedControl<Scope>
          variant="card"
          ariaLabel={t("scope.choice")}
          value={scope}
          onChange={setScope}
          options={[
            {
              value: "new",
              label: t("scope.new"),
              description: t("scope.newHint"),
            },
            {
              value: "all",
              label: t("scope.all"),
              description: t("scope.allHint", { usage }),
            },
          ]}
        />
        <Notice tone="info">{t(`scope.${scope}Notice`)}</Notice>
      </Stack>
    </AppModal>
  );
}
