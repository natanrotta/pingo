import { useState } from "react";
import { MAX_CUSTOM_FIELD_NUMBER } from "@pingo/shared-types";
import type { CustomFieldValue } from "@/modules/custom-fields/domain/entities/CustomField";
import { FormField } from "@/shared/components/forms/FormField";

interface NumberFieldInputProps {
  label: string;
  placeholder: string;
  value: CustomFieldValue | null;
  onChange: (value: number | null) => void;
  error?: string;
  required?: boolean;
}

const numberOf = (text: string) => (text === "" ? null : Number(text));

/** A number with decimals. What is typed stays here: `1.0`, on the way to
 *  `1.05`, reads as 1. */
export function NumberFieldInput({
  value,
  onChange,
  ...field
}: NumberFieldInputProps) {
  const saved = typeof value === "number" ? String(value) : "";
  const [typed, setTyped] = useState(saved);
  return (
    <FormField
      {...field}
      type="number"
      step="any"
      inputMode="decimal"
      textStyle="numeric"
      // A value from outside (a save that came back) is drawn.
      value={numberOf(typed) === value ? typed : saved}
      onChange={(next) => {
        const number = numberOf(next);
        if (number !== null && !(Math.abs(number) <= MAX_CUSTOM_FIELD_NUMBER))
          return;
        setTyped(next);
        onChange(number);
      }}
      autoComplete="off"
    />
  );
}
