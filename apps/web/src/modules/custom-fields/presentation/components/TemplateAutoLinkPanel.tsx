import { Box } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import { MAX_CUSTOM_TEMPLATES_PER_RECORD } from "@pingo/shared-types";
import { useCustomFieldTemplates } from "@/modules/custom-fields/application/query/useCustomFieldTemplates";
import { SwitchRow } from "@/modules/custom-fields/presentation/components/SwitchRow";
import type { TemplateEditorState } from "@/modules/custom-fields/presentation/hooks/useTemplateEditor";
import { Panel } from "@/shared/components/ui/Panel";

const TOGGLES = [
  { key: "appliesToContacts", label: "contacts" },
  { key: "appliesToDeals", label: "deals" },
] as const;

/** What gets the template by itself as it is created. */
export function TemplateAutoLinkPanel({
  editor,
}: {
  editor: TemplateEditorState;
}) {
  const { t } = useTranslation("customFields");
  const { draft, saved, change } = editor;
  const { data: templates = [] } = useCustomFieldTemplates();
  /** Every new record would pass its limit with one more. */
  const isFull = (key: (typeof TOGGLES)[number]["key"]) =>
    !draft[key] &&
    templates.filter((other) => other.id !== saved?.id && other[key]).length >=
      MAX_CUSTOM_TEMPLATES_PER_RECORD;

  return (
    <Panel
      title={t("editor.autoApply")}
      description={t("editor.autoApplyHint")}
    >
      {TOGGLES.map(({ key, label }, index) => (
        <Box
          key={key}
          borderTopWidth={index === 0 ? 0 : "1px"}
          borderColor="border.subtle"
        >
          <SwitchRow
            label={t(`editor.${label}`)}
            hint={
              isFull(key)
                ? t("editor.autoApplyFull", {
                    count: MAX_CUSTOM_TEMPLATES_PER_RECORD,
                  })
                : t(`editor.${label}Hint`)
            }
            checked={draft[key]}
            onChange={(checked) => change({ [key]: checked })}
            isDisabled={isFull(key)}
          />
        </Box>
      ))}
    </Panel>
  );
}
