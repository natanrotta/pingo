import { Stack } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import {
  MAX_CUSTOM_TEMPLATE_DESCRIPTION_LENGTH,
  MAX_CUSTOM_TEMPLATE_NAME_LENGTH,
} from "@pingo/shared-types";
import type { TemplateEditorState } from "@/modules/custom-fields/presentation/hooks/useTemplateEditor";
import { FormField } from "@/shared/components/forms/FormField";
import { TextAreaField } from "@/shared/components/forms/TextAreaField";
import { Panel } from "@/shared/components/ui/Panel";

/** What the template is called and what it is for. */
export function TemplateInfoPanel({ editor }: { editor: TemplateEditorState }) {
  const { t } = useTranslation("customFields");
  const { draft, errors, saved, change } = editor;
  return (
    <Panel title={t("editor.info")}>
      <Stack gap="4" p="4">
        <FormField
          label={t("editor.name")}
          placeholder={t("editor.namePlaceholder")}
          required
          value={draft.name}
          onChange={(name) => change({ name })}
          error={errors.name ? t(errors.name) : undefined}
          maxLength={MAX_CUSTOM_TEMPLATE_NAME_LENGTH}
          autoComplete="off"
          autoFocus={!saved}
        />
        <TextAreaField
          label={t("editor.descriptionLabel")}
          value={draft.description}
          onChange={(description) => change({ description })}
          maxLength={MAX_CUSTOM_TEMPLATE_DESCRIPTION_LENGTH}
          rows={2}
          placeholder={t("editor.descriptionPlaceholder")}
        />
      </Stack>
    </Panel>
  );
}
