import { useState } from "react";
import { Stack, Text } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import type { CustomFieldValues } from "@/modules/custom-fields/domain/entities/CustomField";
import { TemplateFields } from "@/modules/custom-fields/presentation/components/TemplateFields";
import {
  fieldOfDraft,
  type TemplateDraft,
} from "@/modules/custom-fields/presentation/utils/templateDraft";
import { AppModal } from "@/shared/components/ui/AppModal";

interface TemplatePreviewModalProps {
  draft: TemplateDraft;
  isOpen: boolean;
  onClose: () => void;
}

/** The template as a contact or a deal shows it, to try: nothing is kept. */
export function TemplatePreviewModal({
  draft,
  isOpen,
  onClose,
}: TemplatePreviewModalProps) {
  const { t } = useTranslation("customFields");
  return (
    <AppModal
      isOpen={isOpen}
      onClose={onClose}
      title={t("preview.title")}
      description={t("preview.description")}
      size="md"
      maxW="min(48rem, calc(100vw - 24px))"
      scrollBehavior="inside"
      cancelActionLabel={t("preview.close")}
    >
      {/* Mounted with the modal: each opening starts from the defaults. */}
      <Preview draft={draft} />
    </AppModal>
  );
}

function Preview({ draft }: { draft: TemplateDraft }) {
  const { t } = useTranslation("customFields");
  const [typed, setTyped] = useState<CustomFieldValues>({});
  return (
    <Stack gap="4">
      <TemplateFields
        templates={[
          {
            id: "preview",
            name: draft.name.trim() || t("editor.untitled"),
            description: draft.description.trim() || null,
            fields: draft.fields.map(fieldOfDraft),
          },
        ]}
        valueOf={(field) =>
          field.id in typed ? (typed[field.id] ?? null) : field.defaultValue
        }
        onChange={(id, value) =>
          setTyped((current) => ({ ...current, [id]: value }))
        }
      />
      <Text fontSize="xs" color="text.muted">
        {t("preview.disclaimer")}
      </Text>
    </Stack>
  );
}
