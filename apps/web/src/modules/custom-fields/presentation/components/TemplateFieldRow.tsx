import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { useEnterOnMount, useReducedMotion } from "@/shared/lib/motion";
import { memo, useRef } from "react";
import { Box, chakra, Flex, Text } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import { FIELD_TYPE_ICONS } from "@/modules/custom-fields/presentation/utils/fieldTypes";
import {
  displayValue,
  hasOptions,
} from "@/modules/custom-fields/presentation/utils/fieldValue";
import {
  type FieldDraft,
  fieldOfDraft,
} from "@/modules/custom-fields/presentation/utils/templateDraft";
import {
  FiArrowDown,
  FiArrowUp,
  FiEdit2,
  FiGrip,
  FiTrash2,
} from "@/shared/components/icons";
import { ActionMenu } from "@/shared/components/ui/ActionMenu";
import { StatusBadge } from "@/shared/components/ui/StatusBadge";
import { ToneTile } from "@/shared/components/ui/ToneTile";

interface TemplateFieldRowProps {
  field: FieldDraft;
  canMoveUp: boolean;
  canMoveDown: boolean;
  onMove: (key: string, step: 1 | -1) => void;
  onEdit: (field: FieldDraft) => void;
  onRemove: (field: FieldDraft) => void;
}

/** One field of a template: its name, its type, its options, what it starts
 *  with and whether it is required. */
export const TemplateFieldRow = memo(function TemplateFieldRow({
  field,
  canMoveUp,
  canMoveDown,
  onMove,
  onEdit,
  onRemove,
}: TemplateFieldRowProps) {
  const { t } = useTranslation("customFields");
  const { label, type, options, defaultValue } = field;
  const canSort = canMoveUp || canMoveDown;
  const reduced = useReducedMotion();
  const {
    setNodeRef,
    setActivatorNodeRef,
    attributes,
    listeners,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: field.key, disabled: !canSort });
  const content = useRef<HTMLDivElement>(null);
  useEnterOnMount(content, { y: 4 });
  const details = [
    t(`types.${type}`),
    ...(hasOptions(type) ? [options.map((each) => each.label).join(", ")] : []),
    ...(defaultValue === null
      ? []
      : [
          `${t("editor.defaultLabel")}: ${displayValue(fieldOfDraft(field), defaultValue)}`,
        ]),
  ].join(" · ");

  return (
    <Flex
      as="li"
      ref={setNodeRef}
      position="relative"
      zIndex={isDragging ? 1 : undefined}
      bg={isDragging ? "bg.brand.subtle" : "bg.surface"}
      _hover={{ bg: isDragging ? "bg.brand.subtle" : "bg.hover" }}
      style={{
        transform: CSS.Translate.toString(transform),
        transition: reduced ? "none" : transition,
      }}
      align="center"
      gap="2"
      px="3"
      py="3"
      borderTopWidth="1px"
      borderColor="border.subtle"
      _first={{ borderTopWidth: 0 }}
      data-cy="custom-field-row"
    >
      <ToneTile icon={FIELD_TYPE_ICONS[type]} tone="neutral" />
      <Box ref={content} flex="1" minW={0}>
        <chakra.button
          type="button"
          display="block"
          w="full"
          truncate
          fontSize="sm"
          fontWeight="600"
          color="text.primary"
          textAlign="start"
          _hover={{ color: "text.brand" }}
          onClick={() => onEdit(field)}
        >
          {label}
        </chakra.button>
        <Text fontSize="xs" color="text.muted" truncate title={details}>
          {details}
        </Text>
      </Box>
      {canSort ? (
        <chakra.button
          {...attributes}
          {...listeners}
          type="button"
          ref={setActivatorNodeRef}
          aria-label={t("editor.reorder", { name: label })}
          order="-1"
          p="1"
          color="text.muted"
          _hover={{ color: "text.brand" }}
          touchAction="none"
          cursor={isDragging ? "grabbing" : "grab"}
        >
          <FiGrip aria-hidden />
        </chakra.button>
      ) : null}
      {field.isRequired ? (
        <StatusBadge status="info" label={t("editor.isRequired")} hideDot />
      ) : null}
      <ActionMenu
        triggerLabel={t("editor.actions", { name: label })}
        items={[
          {
            label: t("editor.edit"),
            icon: FiEdit2,
            onClick: () => onEdit(field),
          },
          {
            label: t("editor.moveUp"),
            icon: FiArrowUp,
            isDisabled: !canMoveUp,
            onClick: () => onMove(field.key, -1),
          },
          {
            label: t("editor.moveDown"),
            icon: FiArrowDown,
            isDisabled: !canMoveDown,
            onClick: () => onMove(field.key, 1),
          },
          {
            label: t("editor.remove"),
            icon: FiTrash2,
            isDanger: true,
            onClick: () => onRemove(field),
          },
        ]}
      />
    </Flex>
  );
});
