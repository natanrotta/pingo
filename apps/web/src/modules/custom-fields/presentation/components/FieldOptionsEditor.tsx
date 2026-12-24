import { Box, Button, Flex, IconButton, Stack, Text } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import {
  MAX_CUSTOM_FIELD_LABEL_LENGTH,
  MAX_CUSTOM_FIELD_OPTIONS,
} from "@pingo/shared-types";
import {
  addOption,
  canAddOption,
  type FieldDraft,
  removeOption,
} from "@/modules/custom-fields/presentation/utils/templateDraft";
import { FormField } from "@/shared/components/forms/FormField";
import { FiPlus, FiX } from "@/shared/components/icons";

interface FieldOptionsEditorProps {
  field: FieldDraft;
  onChange: (field: FieldDraft) => void;
  /** The option being typed, not added yet. */
  newOption: string;
  onNewOptionChange: (label: string) => void;
  error?: string;
}

/** The options of a field, in order: rename one in place, take it out, add
 *  one with Enter. */
export function FieldOptionsEditor({
  field,
  onChange,
  newOption: label,
  onNewOptionChange: setLabel,
  error,
}: FieldOptionsEditorProps) {
  const { t } = useTranslation("customFields");
  const canAdd =
    field.options.length < MAX_CUSTOM_FIELD_OPTIONS &&
    canAddOption(field, label);
  const add = () => {
    if (!canAdd) return;
    onChange(addOption(field, label));
    setLabel("");
  };

  return (
    <Stack gap="2" role="group" aria-label={t("field.options")}>
      <Text fontSize="sm" fontWeight="medium" color="text.secondary">
        {t("field.options")}
      </Text>
      {field.options.map((option, index) => (
        <Flex key={option.id} align="center" gap="1.5">
          <FormField
            aria-label={t("field.optionLabel", { number: index + 1 })}
            value={option.label}
            onChange={(next) =>
              onChange({
                ...field,
                options: field.options.map((each) =>
                  each.id === option.id ? { ...each, label: next } : each,
                ),
              })
            }
            maxLength={MAX_CUSTOM_FIELD_LABEL_LENGTH}
            size="sm"
          />
          <IconButton
            aria-label={t("field.removeOption", { label: option.label })}
            variant={"quiet" as "ghost"}
            size="sm"
            onClick={() => onChange(removeOption(field, option.id))}
          >
            <FiX />
          </IconButton>
        </Flex>
      ))}
      <Flex align="center" gap="1.5">
        <FormField
          aria-label={t("field.newOption")}
          placeholder={t("field.newOption")}
          value={label}
          onChange={setLabel}
          onKeyDown={(event) => {
            if (event.key !== "Enter") return;
            event.preventDefault();
            add();
          }}
          maxLength={MAX_CUSTOM_FIELD_LABEL_LENGTH}
          size="sm"
        />
        <Button
          size="sm"
          variant="outline"
          flexShrink={0}
          disabled={!canAdd}
          onClick={add}
        >
          <FiPlus aria-hidden />
          {t("field.addOption")}
        </Button>
      </Flex>
      {error ? (
        <Box
          fontSize="xs"
          fontWeight="500"
          color="status.error.fg"
          role="alert"
        >
          {error}
        </Box>
      ) : null}
    </Stack>
  );
}
