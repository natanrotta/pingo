import { useState } from "react";
import type { CustomFieldValue } from "@/modules/custom-fields/domain/entities/CustomField";
import {
  phoneValueOf,
  typedPhoneOf,
} from "@/modules/custom-fields/presentation/utils/fieldValue";
import { PhoneInput } from "@/shared/components/forms/PhoneInput";
import type { TypedPhone } from "@/shared/utils/phoneInput";

interface PhoneFieldInputProps {
  label: string;
  value: CustomFieldValue | null;
  onChange: (value: string | null) => void;
  error?: string;
  required?: boolean;
}

/** A phone kept as E.164. What is typed stays here: half a number does not
 *  say its country. */
export function PhoneFieldInput({
  label,
  value,
  onChange,
  error,
  required,
}: PhoneFieldInputProps) {
  const [typed, setTyped] = useState<TypedPhone>(() => typedPhoneOf(value));
  // A value from outside (a save that came back) is drawn.
  const shown = phoneValueOf(typed) === value ? typed : typedPhoneOf(value);
  return (
    <PhoneInput
      label={label}
      country={shown.country}
      number={shown.number}
      onChange={(next) => {
        setTyped(next);
        onChange(phoneValueOf(next));
      }}
      error={error}
      required={required}
    />
  );
}
