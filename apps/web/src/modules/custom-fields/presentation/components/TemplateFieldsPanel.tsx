import { useState } from "react";
import { Box, Button, chakra, Flex, SimpleGrid, Text } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import {
  CUSTOM_FIELD_TYPES,
  type CustomFieldType,
  MAX_CUSTOM_FIELDS_PER_TEMPLATE,
} from "@pingo/shared-types";
import { TemplateFieldRow } from "@/modules/custom-fields/presentation/components/TemplateFieldRow";
import type { TemplateEditorState } from "@/modules/custom-fields/presentation/hooks/useTemplateEditor";
import type { FieldDraft } from "@/modules/custom-fields/presentation/utils/templateDraft";
import { FiFilter, FiPlus } from "@/shared/components/icons";
import {
  DndContext,
  closestCenter,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import {
  SortableContext,
  sortableKeyboardCoordinates,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { FIELD_TYPE_ICONS } from "../utils/fieldTypes";
import { ToneTile } from "@/shared/components/ui/ToneTile";
import { FilterMenu } from "@/shared/components/ui/FilterMenu";
import { Panel } from "@/shared/components/ui/Panel";

type TypeFilter = CustomFieldType | "ALL";

interface TemplateFieldsPanelProps {
  editor: TemplateEditorState;
  onAdd: (type?: CustomFieldType) => void;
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
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  );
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
            variant="outline"
            onClick={() => {
              setChosen("ALL");
              onAdd();
            }}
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
          <Box p="4">
            <Text fontSize="sm" color="text.secondary" mb="3">
              {t("editor.emptyHint")}
            </Text>
            <SimpleGrid
              gap="2"
              templateColumns={{
                base: "repeat(auto-fit, minmax(min(135px, 100%), 1fr))",
                md: "repeat(3, minmax(0, 1fr))",
              }}
            >
              {CUSTOM_FIELD_TYPES.map((type) => (
                <chakra.button
                  type="button"
                  key={type}
                  textAlign="start"
                  borderWidth="1px"
                  borderColor="border.subtle"
                  borderRadius="lg"
                  p="2.5"
                  transition="background-color 150ms ease, border-color 150ms ease"
                  _hover={{
                    bg: "bg.brand.subtle",
                    borderColor: "border.brand",
                  }}
                  _focusVisible={{ boxShadow: "input-focus" }}
                  onClick={() => onAdd(type)}
                >
                  <Flex align="center" gap="2">
                    <ToneTile icon={FIELD_TYPE_ICONS[type]} tone="info" />
                    <Box minW="0">
                      <Text
                        fontSize="sm"
                        fontWeight="medium"
                        color="text.primary"
                        overflowWrap="anywhere"
                      >
                        {t(`types.${type}`)}
                      </Text>
                      <Text
                        hideBelow="md"
                        fontSize="xs"
                        color="text.muted"
                        truncate
                      >
                        {t(`examples.${type}`)}
                      </Text>
                    </Box>
                  </Flex>
                </chakra.button>
              ))}
            </SimpleGrid>
          </Box>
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
        <DndContext
          sensors={sensors}
          collisionDetection={closestCenter}
          onDragEnd={({ active, over }) => {
            if (!over || active.id === over.id || filter !== "ALL") return;
            const from = fields.findIndex((field) => field.key === active.id);
            const to = fields.findIndex((field) => field.key === over.id);
            if (from >= 0 && to >= 0) moveFieldBy(String(active.id), to - from);
          }}
        >
          <SortableContext
            items={shown.map((field) => field.key)}
            strategy={verticalListSortingStrategy}
          >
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
          </SortableContext>
        </DndContext>
      )}
    </Panel>
  );
}
