import { GridItem, IconButton, SimpleGrid } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import type {
  CustomFieldValue,
  ShownField,
} from "@/modules/custom-fields/domain/entities/CustomField";
import { CustomFieldInput } from "@/modules/custom-fields/presentation/components/CustomFieldInput";
import type { FieldProblem } from "@/modules/custom-fields/presentation/utils/fieldValue";
import { FiX } from "@/shared/components/icons";

interface FieldsGridProps<F extends ShownField> {
  fields: F[];
  valueOf: (field: F) => CustomFieldValue | null;
  errorOf?: (field: F) => FieldProblem | undefined;
  onChange: (fieldId: string, value: CustomFieldValue | null) => void;
  /** Without it, every field stays. */
  onRemove?: (field: F) => void;
}

/** The inputs of a template, two by two; the long ones take the whole row. */
export function FieldsGrid<F extends ShownField>({
  fields,
  valueOf,
  errorOf,
  onChange,
  onRemove,
}: FieldsGridProps<F>) {
  const { t } = useTranslation("customFields");
  return (
    <SimpleGrid columns={{ base: 1, md: 2 }} gap="4">
      {fields.map((field) => {
        const problem = errorOf?.(field);
        const isWide =
          field.type === "RICH_TEXT" || field.type === "MULTI_OPTION";
        return (
          <GridItem
            key={field.id}
            colSpan={isWide ? { base: 1, md: 2 } : 1}
            minW={0}
            position="relative"
          >
            <CustomFieldInput
              field={field}
              label={field.label}
              value={valueOf(field)}
              onChange={(value) => onChange(field.id, value)}
              error={problem ? t(`errors.${problem}`) : undefined}
              required={field.isRequired}
            />
            {onRemove ? (
              // On the line of the label, after the input for the keyboard.
              <IconButton
                type="button"
                aria-label={t("record.hideField", { name: field.label })}
                title={t("record.hideField", { name: field.label })}
                variant={"quiet" as "ghost"}
                size="2xs"
                position="absolute"
                top="-0.5"
                insetEnd="0"
                onClick={() => onRemove(field)}
              >
                <FiX />
              </IconButton>
            ) : null}
          </GridItem>
        );
      })}
    </SimpleGrid>
  );
}
