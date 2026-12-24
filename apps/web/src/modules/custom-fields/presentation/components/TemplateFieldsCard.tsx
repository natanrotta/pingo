import type { ReactNode } from "react";
import { Box, Flex, IconButton, Stack, Text } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import type {
  CustomFieldValue,
  ShownField,
} from "@/modules/custom-fields/domain/entities/CustomField";
import { FieldsGrid } from "@/modules/custom-fields/presentation/components/FieldsGrid";
import {
  displayValue,
  type FieldProblem,
  isBlank,
} from "@/modules/custom-fields/presentation/utils/fieldValue";
import { FiX } from "@/shared/components/icons";
import { StatusBadge } from "@/shared/components/ui/StatusBadge";

interface TemplateFieldsCardProps<F extends ShownField> {
  template: {
    id: string;
    name: string;
    description: string | null;
    fields: F[];
  };
  valueOf: (field: F) => CustomFieldValue | null;
  errorOf?: (field: F) => FieldProblem | undefined;
  onChange: (fieldId: string, value: CustomFieldValue | null) => void;
  /** Without it, the template stays (a preview). */
  onUnlink?: () => void;
  /** Takes one field out of this record. Without it, every field stays. */
  onRemoveField?: (field: F) => void;
  /** Said under the header: what the template of this record needs. */
  notice?: ReactNode;
  isDisabled?: boolean;
}

/** A template linked to a record: its fields, two by two, and how many are
 *  answered. A field outside its version shows what was answered, read only. */
export function TemplateFieldsCard<
  F extends ShownField & { isArchived?: boolean },
>({
  template,
  valueOf,
  errorOf,
  onChange,
  onUnlink,
  onRemoveField,
  notice,
  isDisabled = false,
}: TemplateFieldsCardProps<F>) {
  const { t } = useTranslation("customFields");
  const live = template.fields.filter((field) => !field.isArchived);
  const archived = template.fields.filter((field) => field.isArchived);
  const filled = live.filter((field) => !isBlank(valueOf(field))).length;
  const isMissing = live.some(
    (field) => field.isRequired && isBlank(valueOf(field)),
  );

  return (
    <Box
      as="section"
      aria-label={template.name}
      borderWidth="1px"
      borderColor="border.subtle"
      borderRadius="xl"
      data-cy="custom-template-card"
    >
      <Flex
        align="center"
        gap="3"
        ps="4"
        pe={onUnlink ? "2" : "4"}
        minH="12"
        py="2"
        borderBottomWidth="1px"
        borderColor="border.subtle"
      >
        <Box flex="1" minW={0}>
          <Text
            fontSize="sm"
            fontWeight="semibold"
            color="text.primary"
            truncate
          >
            {template.name}
          </Text>
          {template.description ? (
            <Text fontSize="xs" color="text.muted" truncate>
              {template.description}
            </Text>
          ) : null}
        </Box>
        <StatusBadge
          status={isMissing ? "warning" : "neutral"}
          label={t("fields.filled", { filled, total: live.length })}
          hideDot
        />
        {onUnlink ? (
          <IconButton
            aria-label={t("record.unlink", { name: template.name })}
            title={t("record.unlink", { name: template.name })}
            variant={"quiet" as "ghost"}
            size="sm"
            disabled={isDisabled}
            onClick={onUnlink}
          >
            <FiX />
          </IconButton>
        ) : null}
      </Flex>
      {notice ? (
        <Box px="4" pt="4">
          {notice}
        </Box>
      ) : null}
      <Box p="4">
        {live.length === 0 ? (
          <Text fontSize="sm" color="text.muted">
            {t("record.noFields")}
          </Text>
        ) : (
          <FieldsGrid
            fields={live}
            valueOf={valueOf}
            errorOf={errorOf}
            onChange={onChange}
            onRemove={onRemoveField}
          />
        )}
      </Box>
      {archived.length > 0 ? (
        <Stack
          gap="1"
          px="4"
          py="3"
          borderTopWidth="1px"
          borderColor="border.subtle"
          fontSize="xs"
          color="text.muted"
        >
          <Text>{t("fields.archived")}</Text>
          {archived.map((field) => {
            const value = valueOf(field);
            return (
              <Flex key={field.id} align="center" gap="2">
                <Text flex="1" minW={0} color="text.secondary" lineClamp={3}>
                  {field.label}:{" "}
                  {value === null ? "" : displayValue(field, value)}
                </Text>
                {onRemoveField ? (
                  <IconButton
                    type="button"
                    aria-label={t("record.hideField", { name: field.label })}
                    title={t("record.hideField", { name: field.label })}
                    variant={"quiet" as "ghost"}
                    size="2xs"
                    onClick={() => onRemoveField(field)}
                  >
                    <FiX />
                  </IconButton>
                ) : null}
              </Flex>
            );
          })}
        </Stack>
      ) : null}
    </Box>
  );
}
