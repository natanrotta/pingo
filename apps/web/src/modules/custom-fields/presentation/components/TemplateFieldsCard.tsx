import { Box, Flex, IconButton, Stack, Text } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import type {
  CustomField,
  CustomFieldValue,
} from "@/modules/custom-fields/domain/entities/CustomField";
import { FieldsGrid } from "@/modules/custom-fields/presentation/components/FieldsGrid";
import {
  displayValue,
  type FieldProblem,
  isBlank,
} from "@/modules/custom-fields/presentation/utils/fieldValue";
import { FiX } from "@/shared/components/icons";
import { StatusBadge } from "@/shared/components/ui/StatusBadge";

interface TemplateFieldsCardProps<F extends CustomField> {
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
  isDisabled?: boolean;
}

/** A template linked to a record: its fields, two by two, and how many are
 *  answered. A field deleted from it shows what was answered, read only. */
export function TemplateFieldsCard<
  F extends CustomField & { isArchived?: boolean },
>({
  template,
  valueOf,
  errorOf,
  onChange,
  onUnlink,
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
      <Box p="4">
        <FieldsGrid
          fields={live}
          valueOf={valueOf}
          errorOf={errorOf}
          onChange={onChange}
        />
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
              <Text key={field.id} color="text.secondary" lineClamp={3}>
                {field.label}:{" "}
                {value === null ? "" : displayValue(field, value)}
              </Text>
            );
          })}
        </Stack>
      ) : null}
    </Box>
  );
}
