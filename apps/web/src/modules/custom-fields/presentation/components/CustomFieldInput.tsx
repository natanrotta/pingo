import { useId } from "react";
import { Flex, Stack, Text } from "@chakra-ui/react";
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
import { CheckboxField } from "@/shared/components/forms/CheckboxField";
import { FormField } from "@/shared/components/forms/FormField";
import { MoneyField } from "@/shared/components/forms/MoneyField";
import { RichTextField } from "@/shared/components/forms/RichTextField";
import { SelectField } from "@/shared/components/forms/SelectField";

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
          value={text || null}
          onChange={onChange}
          maxLength={MAX_CUSTOM_FIELD_RICH_TEXT_LENGTH}
        />
      );
    case "NUMBER":
      return <NumberFieldInput {...shared} value={value} onChange={onChange} />;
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
      return (
        <SelectField
          {...shared}
          value={text}
          onChange={(next) => onChange(next || null)}
          options={[
            { value: "", label: t("fields.noOption") },
            ...field.options
              // One taken out of the field stays only where it is the answer.
              .filter(({ id, isArchived }) => !isArchived || id === value)
              .map((option) => ({
                value: option.id,
                label: option.isArchived
                  ? t("fields.archivedOption", { label: option.label })
                  : option.label,
              })),
          ]}
        />
      );
    case "MULTI_OPTION":
      return (
        <OptionsInput
          options={field.options}
          label={label}
          value={Array.isArray(value) ? value : []}
          onChange={onChange}
          error={error}
          required={required}
        />
      );
    case "DATE":
    case "HOUR":
      return (
        <FormField
          {...shared}
          type={field.type === "DATE" ? "date" : "time"}
          value={text}
          onChange={(next) => onChange(next || null)}
        />
      );
  }
}

/** The options of a field that takes more than one, ticked. */
function OptionsInput({
  options,
  label,
  value,
  onChange,
  error,
  required,
}: {
  options: CustomField["options"];
  label: string;
  value: string[];
  onChange: (value: string[] | null) => void;
  error?: string;
  required?: boolean;
}) {
  const { t } = useTranslation("customFields");
  const labelId = useId();
  // One of another version (a merged contact's) is not offered here, and the
  // API refuses it in a new answer.
  const known = value.filter((id) => options.some((each) => each.id === id));
  const toggle = (id: string, isOn: boolean) => {
    const next = isOn ? [...known, id] : known.filter((each) => each !== id);
    onChange(next.length > 0 ? next : null);
  };
  return (
    <Stack gap="1.5" minW={0} role="group" aria-labelledby={labelId}>
      <Text
        id={labelId}
        fontSize="sm"
        fontWeight="medium"
        color="text.secondary"
      >
        {label}
        {required ? (
          <Text as="span" color="status.error.fg" ms="1" aria-hidden>
            *
          </Text>
        ) : null}
      </Text>
      <Flex
        wrap="wrap"
        columnGap="5"
        rowGap="2.5"
        maxH="180px"
        overflowY="auto"
        px="3"
        py="2.5"
        borderWidth="1px"
        borderColor={error ? "status.error.fg" : "border.default"}
        borderRadius="md"
      >
        {options
          .filter(({ id, isArchived }) => !isArchived || value.includes(id))
          .map((option) => (
            <CheckboxField
              key={option.id}
              label={
                option.isArchived
                  ? t("fields.archivedOption", { label: option.label })
                  : option.label
              }
              checked={value.includes(option.id)}
              onChange={(isOn) => toggle(option.id, isOn)}
            />
          ))}
      </Flex>
      {error ? (
        <Text
          fontSize="xs"
          fontWeight="500"
          color="status.error.fg"
          role="alert"
        >
          {error}
        </Text>
      ) : null}
    </Stack>
  );
}
