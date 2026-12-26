import { memo, type ReactNode } from "react";
import { Field } from "@/components/ui/field";
import {
  NativeSelectField,
  NativeSelectRoot,
} from "@/components/ui/native-select";
import type { NativeSelect } from "@chakra-ui/react";

export interface SelectOption {
  label: string;
  value: string;
}

interface SelectFieldProps extends Omit<
  NativeSelect.FieldProps,
  "onChange" | "value"
> {
  label?: ReactNode;
  options: SelectOption[];
  controlSize?: NativeSelect.RootProps["size"];
  value: string;
  error?: string;
  onChange: (value: string) => void;
  isDisabled?: boolean;
  required?: boolean;
}

function SelectFieldComponent({
  label,
  options,
  controlSize,
  value,
  error,
  onChange,
  placeholder,
  isDisabled = false,
  required,
  ...props
}: SelectFieldProps) {
  return (
    <Field
      invalid={Boolean(error)}
      disabled={isDisabled}
      label={label}
      required={required}
      errorText={error}
    >
      <NativeSelectRoot disabled={isDisabled} size={controlSize}>
        <NativeSelectField
          value={value}
          onChange={(event) => onChange(event.target.value)}
          color={value ? undefined : "text.muted"}
          {...props}
        >
          {placeholder && (
            <option value="" disabled hidden>
              {placeholder}
            </option>
          )}
          {options.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </NativeSelectField>
      </NativeSelectRoot>
    </Field>
  );
}

export const SelectField = memo(SelectFieldComponent);
