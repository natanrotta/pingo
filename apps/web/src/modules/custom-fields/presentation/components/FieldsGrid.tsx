import { GridItem, SimpleGrid } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import type {
  CustomField,
  CustomFieldValue,
} from "@/modules/custom-fields/domain/entities/CustomField";
import { CustomFieldInput } from "@/modules/custom-fields/presentation/components/CustomFieldInput";
import type { FieldProblem } from "@/modules/custom-fields/presentation/utils/fieldValue";

interface FieldsGridProps<F extends CustomField> {
  fields: F[];
  valueOf: (field: F) => CustomFieldValue | null;
  errorOf?: (field: F) => FieldProblem | undefined;
  onChange: (fieldId: string, value: CustomFieldValue | null) => void;
}

/** The inputs of a template, two by two; the long ones take the whole row. */
export function FieldsGrid<F extends CustomField>({
  fields,
  valueOf,
  errorOf,
  onChange,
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
          >
            <CustomFieldInput
              field={field}
              label={field.label}
              value={valueOf(field)}
              onChange={(value) => onChange(field.id, value)}
              error={problem ? t(`errors.${problem}`) : undefined}
              required={field.isRequired}
            />
          </GridItem>
        );
      })}
    </SimpleGrid>
  );
}
