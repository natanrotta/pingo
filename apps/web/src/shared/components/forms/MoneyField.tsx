import { memo } from "react";
import { Text } from "@chakra-ui/react";
import { centsFromTyped, formatCents } from "@/shared/utils/money";
import { FormField } from "./FormField";

interface MoneyFieldProps {
  label: string;
  /** In cents; `null` is empty. */
  value: number | null;
  onChange: (cents: number | null) => void;
  max: number;
  placeholder?: string;
  helperText?: string;
  onBlur?: () => void;
  "data-cy"?: string;
}

/** A sum of money typed as a cash register does: each digit comes in from the
 *  right, so "1234" reads R$ 12,34. Kept in cents. */
export const MoneyField = memo(function MoneyField({
  label,
  value,
  onChange,
  max,
  placeholder = "0,00",
  helperText,
  onBlur,
  "data-cy": dataCy,
}: MoneyFieldProps) {
  return (
    <FormField
      label={label}
      helperText={helperText}
      value={value === null ? "" : formatCents(value, false)}
      onChange={(text) => onChange(centsFromTyped(text, max))}
      onBlur={onBlur}
      placeholder={placeholder}
      inputMode="numeric"
      autoComplete="off"
      textStyle="numeric"
      startElement={
        <Text as="span" fontSize="sm" fontWeight="medium">
          R$
        </Text>
      }
      data-cy={dataCy}
    />
  );
});
