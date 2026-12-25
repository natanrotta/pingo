import { useState } from "react";
import { Box, Icon, Stack, Text } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import {
  CUSTOM_FIELD_TYPES,
  type CustomFieldType,
  MAX_CUSTOM_FIELD_LABEL_LENGTH,
  MAX_CUSTOM_FIELD_OPTIONS,
} from "@pingo/shared-types";
import { CustomFieldInput } from "@/modules/custom-fields/presentation/components/CustomFieldInput";
import { FieldOptionsEditor } from "@/modules/custom-fields/presentation/components/FieldOptionsEditor";
import { SwitchRow } from "@/modules/custom-fields/presentation/components/SwitchRow";
import { FIELD_TYPE_ICONS } from "@/modules/custom-fields/presentation/utils/fieldTypes";
import { hasOptions } from "@/modules/custom-fields/presentation/utils/fieldValue";
import {
  addOption,
  canAddOption,
  changeType,
  type FieldDraft,
  fieldErrorsOf,
  fieldOfDraft,
  hasErrors,
  newField,
} from "@/modules/custom-fields/presentation/utils/templateDraft";
import { FormField } from "@/shared/components/forms/FormField";
import { FiPlus } from "@/shared/components/icons";
import { AppModal } from "@/shared/components/ui/AppModal";
import { Notice } from "@/shared/components/ui/Notice";
import { SegmentedControl } from "@/shared/components/ui/SegmentedControl";

interface FieldModalProps {
  /** The field to change; `null` makes a new one. Mount one per opening. */
  initialType?: CustomFieldType;
  field: FieldDraft | null;
  /** How many more the template takes. */
  remaining: number;
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (field: FieldDraft) => void;
}

/** A field of a template, new or not: its name, its type, the options of a
 *  select, what it starts with and whether it is required. */
export function FieldModal({
  initialType = "TEXT",
  field: initial,
  remaining,
  isOpen,
  onClose,
  onSubmit,
}: FieldModalProps) {
  const { t } = useTranslation("customFields");
  const [field, setField] = useState<FieldDraft>(
    () => initial ?? { ...newField(), type: initialType },
  );
  const [isChecked, setChecked] = useState(false);
  const [newOption, setNewOption] = useState("");
  // An option typed and not added yet counts.
  const complete =
    hasOptions(field.type) &&
    field.options.length < MAX_CUSTOM_FIELD_OPTIONS &&
    canAddOption(field, newOption)
      ? addOption(field, newOption)
      : field;
  const errors = fieldErrorsOf(complete);
  if (hasOptions(field.type) && newOption.trim() && complete === field)
    errors.options = "field.errors.sameOption";
  const errorText = (key?: string) => (isChecked && key ? t(key) : undefined);
  const isAnswered = field.answerCount > 0;
  const isRetyped =
    field.savedType !== undefined && field.savedType !== field.type;

  return (
    <AppModal
      isOpen={isOpen}
      onClose={onClose}
      title={t(initial ? "field.edit" : "field.add")}
      size="md"
      maxW="min(40rem, calc(100vw - 24px))"
      scrollBehavior="inside"
      submitOnEnter
      // Nothing typed is lost to a click outside.
      isDismissible={false}
      primaryActionLabel={t(initial ? "field.save" : "field.submit")}
      primaryActionIcon={initial ? undefined : <FiPlus aria-hidden />}
      isPrimaryDisabled={!field.label.trim()}
      onPrimaryAction={() =>
        hasErrors(errors)
          ? setChecked(true)
          : onSubmit({ ...complete, label: field.label.trim() })
      }
      footerLeft={
        initial ? undefined : (
          <Text fontSize="xs" hideBelow="md" color="text.muted">
            {t("field.remaining", { count: remaining })}
          </Text>
        )
      }
    >
      <Stack gap="3">
        {isAnswered && !isRetyped ? (
          <Notice tone="info">
            {t("field.answers", { count: field.answerCount })}
          </Notice>
        ) : null}
        <FormField
          label={t("field.label")}
          placeholder={t("field.labelPlaceholder")}
          value={field.label}
          onChange={(label) => setField({ ...field, label })}
          error={errorText(errors.label)}
          maxLength={MAX_CUSTOM_FIELD_LABEL_LENGTH}
          autoComplete="off"
        />
        <Stack
          gap="1.5"
          css={{
            "& [role=radiogroup]": {
              gridTemplateColumns:
                "repeat(auto-fit, minmax(min(100%, min(150px, 40vw)), 1fr))",
            },
            "& [role=radio]": {
              whiteSpace: "normal",
              textAlign: "start",
              height: "auto",
              minH: "8",
              py: "1",
            },
          }}
        >
          <Box
            display="flex"
            alignItems="center"
            justifyContent="space-between"
            gap="2"
          >
            <Text textStyle="label" fontSize="sm">
              {t("field.type")}
            </Text>
            <Text color="text.muted" fontSize="xs" aria-live="polite">
              {t(`examples.${field.type}`)}
            </Text>
          </Box>
          <SegmentedControl
            variant="grid"
            ariaLabel={t("field.type")}
            value={field.type}
            onChange={(type) => {
              if (type === field.type) return;
              if (!hasOptions(type)) setNewOption("");
              setField(changeType(field, type));
              setChecked(false);
            }}
            options={CUSTOM_FIELD_TYPES.map((type) => {
              const TypeIcon = FIELD_TYPE_ICONS[type];
              return {
                value: type,
                label: t(`types.${type}`),
                icon: (
                  <Icon boxSize="4">
                    <TypeIcon />
                  </Icon>
                ),
              };
            })}
          />
          {isRetyped ? (
            <Notice>
              {isAnswered
                ? t("field.retypeAnswered", { count: field.answerCount })
                : t("field.retype")}
            </Notice>
          ) : null}
        </Stack>
        {hasOptions(field.type) ? (
          <FieldOptionsEditor
            field={field}
            onChange={setField}
            newOption={newOption}
            onNewOptionChange={setNewOption}
            error={errorText(errors.options)}
          />
        ) : null}
        <Stack gap="1.5">
          <CustomFieldInput
            // Another type is another input, with nothing of the last one.
            key={field.type}
            field={fieldOfDraft(field)}
            label={t("field.defaultValue")}
            value={field.defaultValue}
            onChange={(defaultValue) => setField({ ...field, defaultValue })}
            error={errorText(errors.value)}
          />
          <Text fontSize="xs" color="text.muted">
            {t("field.defaultHint")}
          </Text>
        </Stack>
        <Box borderWidth="1px" borderColor="border.subtle" borderRadius="xl">
          <SwitchRow
            label={t("field.required")}
            hint={t("field.requiredHint")}
            checked={field.isRequired}
            onChange={(isRequired) => setField({ ...field, isRequired })}
          />
        </Box>
      </Stack>
    </AppModal>
  );
}
