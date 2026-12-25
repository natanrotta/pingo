import { useTranslation } from "react-i18next";
import {
  MAX_CUSTOM_FIELD_CENTS,
  MAX_CUSTOM_FIELD_RICH_TEXT_LENGTH,
  MAX_CUSTOM_FIELD_TEXT_LENGTH,
} from "@pingo/shared-types";
import type {
  CustomField,
  CustomFieldValue,
} from "@/modules/custom-fields/domain/entities/CustomField";
import { NumberFieldInput } from "@/modules/custom-fields/presentation/components/NumberFieldInput";
import { PhoneFieldInput } from "@/modules/custom-fields/presentation/components/PhoneFieldInput";
import { DateFieldInput } from "./DateFieldInput";
import { HourFieldInput } from "./HourFieldInput";
import { OptionFieldInput } from "./OptionFieldInput";
import { FormField } from "@/shared/components/forms/FormField";
import { MoneyField } from "@/shared/components/forms/MoneyField";
import { RichTextField } from "@/shared/components/forms/RichTextField";

interface CustomFieldInputProps {
  field: Pick<CustomField, "type" | "options">;
  label: string;
  value: CustomFieldValue | null;
  onChange: (value: CustomFieldValue | null) => void;
  error?: string;
  required?: boolean;
}

/** The input of one custom field, by its type. */
export function CustomFieldInput({
  field,
  label,
  value,
  onChange,
  error,
  required,
}: CustomFieldInputProps) {
  const { t } = useTranslation("customFields");
  const shared = { label, error, required };
  const text = typeof value === "string" ? value : "";

  switch (field.type) {
    case "TEXT":
      return (
        <FormField
          {...shared}
          placeholder={t("fields.textPlaceholder")}
          value={text}
          onChange={(next) => onChange(next || null)}
          maxLength={MAX_CUSTOM_FIELD_TEXT_LENGTH}
          autoComplete="off"
        />
      );
    case "RICH_TEXT":
      return (
        <RichTextField
          {...shared}
          placeholder={t("fields.textPlaceholder")}
          value={text || null}
          onChange={onChange}
          maxLength={MAX_CUSTOM_FIELD_RICH_TEXT_LENGTH}
        />
      );
    case "NUMBER":
      return (
        <NumberFieldInput
          {...shared}
          placeholder={t("fields.numberPlaceholder")}
          value={value}
          onChange={onChange}
        />
      );
    case "MONETARY":
      return (
        <MoneyField
          {...shared}
          value={typeof value === "number" ? value : null}
          onChange={onChange}
          max={MAX_CUSTOM_FIELD_CENTS}
        />
      );
    case "PHONE":
      return <PhoneFieldInput {...shared} value={value} onChange={onChange} />;
    case "OPTION":
    case "MULTI_OPTION":
      return (
        <OptionFieldInput
          {...shared}
          multiple={field.type === "MULTI_OPTION"}
          options={field.options}
          value={typeof value === "number" ? null : value}
          onChange={onChange}
        />
      );
    case "DATE":
      return <DateFieldInput {...shared} value={text} onChange={onChange} />;
    case "HOUR":
      return <HourFieldInput {...shared} value={text} onChange={onChange} />;
  }
}
