import { useState } from "react";
import { Box, Button, chakra, Text } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import {
  CUSTOM_FIELD_TYPES,
  type CustomFieldType,
  MAX_CUSTOM_FIELDS_PER_TEMPLATE,
} from "@pingo/shared-types";
import { TemplateFieldRow } from "@/modules/custom-fields/presentation/components/TemplateFieldRow";
import type { TemplateEditorState } from "@/modules/custom-fields/presentation/hooks/useTemplateEditor";
import type { FieldDraft } from "@/modules/custom-fields/presentation/utils/templateDraft";
import { FiFilter, FiListOrdered, FiPlus } from "@/shared/components/icons";
import { EmptyState } from "@/shared/components/ui/EmptyState";
import { FilterMenu } from "@/shared/components/ui/FilterMenu";
import { Panel } from "@/shared/components/ui/Panel";

type TypeFilter = CustomFieldType | "ALL";

interface TemplateFieldsPanelProps {
  editor: TemplateEditorState;
  onAdd: () => void;
  onEdit: (field: FieldDraft) => void;
  onRemove: (field: FieldDraft) => void;
}

/** The fields of a template, in the order the records show them. */
export function TemplateFieldsPanel({
  editor,
  onAdd,
  onEdit,
  onRemove,
}: TemplateFieldsPanelProps) {
  const { t } = useTranslation("customFields");
  const { errors, moveFieldBy } = editor;
  const { fields } = editor.draft;
  const [chosen, setChosen] = useState<TypeFilter>("ALL");
  const types = CUSTOM_FIELD_TYPES.filter((type) =>
    fields.some((field) => field.type === type),
  );
  // The last field of the type chosen may be gone.
  const filter = chosen !== "ALL" && types.includes(chosen) ? chosen : "ALL";
  const shown =
    filter === "ALL" ? fields : fields.filter(({ type }) => type === filter);
  const required = fields.filter(({ isRequired }) => isRequired).length;

  return (
    <Panel
      title={t("editor.fields")}
      description={[
        t("editor.ofMax", {
          count: fields.length,
          max: MAX_CUSTOM_FIELDS_PER_TEMPLATE,
        }),
        ...(required > 0 ? [t("editor.required", { count: required })] : []),
      ].join(" · ")}
      actions={
        <>
          {types.length > 1 ? (
            <FilterMenu<TypeFilter>
              label={t("editor.filter")}
              icon={FiFilter}
              value={filter}
              allValue="ALL"
              options={[
                { value: "ALL", label: t("editor.all") },
                ...types.map((type) => ({
                  value: type,
                  label: t(`types.${type}`),
                })),
              ]}
              onChange={setChosen}
              dataCy="custom-field-filter"
            />
          ) : null}
          <Button
            size="sm"
            aria-label={t("editor.addField")}
            onClick={onAdd}
            disabled={fields.length >= MAX_CUSTOM_FIELDS_PER_TEMPLATE}
            data-cy="custom-field-add"
          >
            <FiPlus aria-hidden />
            <chakra.span hideBelow="sm">{t("editor.addField")}</chakra.span>
          </Button>
        </>
      }
    >
      {fields.length === 0 ? (
        <>
          <EmptyState
            size="sm"
            icon={FiListOrdered}
            title={t("editor.empty")}
            description={t("editor.emptyHint")}
          />
          {errors.fields ? (
            <Text
              pb="6"
              fontSize="sm"
              color="status.error.fg"
              textAlign="center"
              role="alert"
            >
              {t(errors.fields)}
            </Text>
          ) : null}
        </>
      ) : (
        <Box as="ul" listStyleType="none" data-cy="custom-template-fields">
          {shown.map((field) => (
            <TemplateFieldRow
              key={field.key}
              field={field}
              // Its place is among all of them.
              canMoveUp={filter === "ALL" && field !== fields[0]}
              canMoveDown={
                filter === "ALL" && field !== fields[fields.length - 1]
              }
              onMove={moveFieldBy}
              onEdit={onEdit}
              onRemove={onRemove}
            />
          ))}
        </Box>
      )}
    </Panel>
  );
}
