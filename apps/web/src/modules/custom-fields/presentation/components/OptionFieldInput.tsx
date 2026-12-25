import { useMemo } from "react";
import { createListCollection, Flex, Icon, Select } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import { fieldBase } from "@pingo/theme";
import { Field } from "@/components/ui/field";
import type { CustomFieldOption } from "../../domain/entities/CustomField";
import { FiCheck, FiChevronDown, FiX } from "@/shared/components/icons";

interface OptionFieldInputProps {
  label: string;
  error?: string;
  required?: boolean;
  options: CustomFieldOption[];
  multiple: boolean;
  value: string | string[] | null;
  onChange: (value: string | string[] | null) => void;
}

export function OptionFieldInput({
  options,
  multiple,
  value,
  onChange,
  ...field
}: OptionFieldInputProps) {
  const { t } = useTranslation("customFields");
  // One of another version (a merged contact's) is not offered here, and the
  // API refuses it in a new answer.
  const selected = useMemo(
    () =>
      (Array.isArray(value) ? value : value ? [value] : []).filter((id) =>
        options.some((option) => option.id === id),
      ),
    [options, value],
  );
  // An archived choice can be removed but cannot be selected again.
  const collection = useMemo(
    () =>
      createListCollection({
        items: options
          .filter(
            (option) => !option.isArchived || selected.includes(option.id),
          )
          .map((option) => ({
            value: option.id,
            label: option.isArchived
              ? t("fields.archivedOption", { label: option.label })
              : option.label,
          })),
      }),
    [options, selected, t],
  );

  return (
    <Field
      label={field.label}
      required={field.required}
      invalid={!!field.error}
      errorText={field.error}
    >
      <Select.Root
        collection={collection}
        multiple={multiple}
        value={selected}
        onValueChange={({ value: next }) =>
          onChange(!next.length ? null : multiple ? next : next[0]!)
        }
        closeOnSelect={!multiple}
        size="sm"
        colorPalette="brand"
        positioning={{
          placement: "bottom-start",
          strategy: "fixed",
          sameWidth: true,
          gutter: 6,
          hideWhenDetached: true,
        }}
        lazyMount
        unmountOnExit
        translations={{ clearTriggerLabel: t("common:actions.clear") }}
      >
        <Select.HiddenSelect />
        <Select.Control>
          <Select.Trigger
            {...fieldBase}
            focusVisibleRing="none"
            pe={selected.length ? "14" : "8"}
            px="2.5"
            _expanded={{
              borderColor: "border.focus",
              boxShadow: "input-focus",
            }}
          >
            <Select.ValueText
              truncate
              color={selected.length ? "text.primary" : "text.muted"}
              placeholder={t("fields.select")}
            />
          </Select.Trigger>
          <Select.IndicatorGroup gap="2" color="text.muted">
            {selected.length ? (
              <Select.ClearTrigger>
                <FiX />
              </Select.ClearTrigger>
            ) : null}
            <Select.Indicator>
              <FiChevronDown />
            </Select.Indicator>
          </Select.IndicatorGroup>
        </Select.Control>
        <Select.Positioner>
          <Select.Content
            w="var(--reference-width)"
            maxH="min(264px, var(--available-height))"
            p="1.5"
          >
            {!collection.items.length ? (
              <Flex px="2" py="1.5" fontSize="sm" color="text.muted">
                {t("fields.noOptions")}
              </Flex>
            ) : null}
            {collection.items.map((item) => {
              const checked = selected.includes(item.value);
              return (
                <Select.Item
                  key={item.value}
                  item={item}
                  gap="2.5"
                  py="1.5"
                  cursor="pointer"
                >
                  {multiple ? (
                    <Flex
                      aria-hidden
                      boxSize="4"
                      align="center"
                      justify="center"
                      flexShrink={0}
                      borderWidth="1px"
                      borderRadius="sm"
                      borderColor={checked ? "border.brand" : "border.default"}
                      bg={checked ? "bg.brand.solid" : "bg.surface"}
                      transition="background-color 150ms ease, border-color 150ms ease"
                    >
                      {checked ? (
                        <Icon boxSize="3.5" color="text.onBrand">
                          <FiCheck />
                        </Icon>
                      ) : null}
                    </Flex>
                  ) : null}
                  <Select.ItemText flex="1" overflowWrap="anywhere">
                    {item.label}
                  </Select.ItemText>
                  {!multiple ? (
                    <Select.ItemIndicator>
                      <FiCheck />
                    </Select.ItemIndicator>
                  ) : null}
                </Select.Item>
              );
            })}
          </Select.Content>
        </Select.Positioner>
      </Select.Root>
    </Field>
  );
}
