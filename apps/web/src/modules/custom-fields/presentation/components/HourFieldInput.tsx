import { Combobox, createListCollection, Flex, Kbd } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import { fieldBase } from "@pingo/theme";
import { Field } from "@/components/ui/field";

const hours = createListCollection({
  items: Array.from({ length: 96 }, (_, index) => {
    const hour = String(Math.floor(index / 4)).padStart(2, "0");
    const minute = String((index % 4) * 15).padStart(2, "0");
    return `${hour}:${minute}`;
  }),
});

interface HourFieldInputProps {
  label: string;
  error?: string;
  required?: boolean;
  value: string;
  onChange: (value: string | null) => void;
}

/** Quarter-hour suggestions do not restrict the minutes a user may type. */
export function HourFieldInput({
  label,
  error,
  required,
  value,
  onChange,
}: HourFieldInputProps) {
  const { t } = useTranslation("customFields");
  return (
    <Field
      label={label}
      required={required}
      invalid={!!error}
      errorText={error}
    >
      <Combobox.Root
        collection={hours}
        inputValue={value}
        scrollToIndexFn={({ getElement }) =>
          getElement()?.scrollIntoView({ block: "nearest" })
        }
        openOnClick
        allowCustomValue
        onSelect={({ itemValue }) => onChange(itemValue)}
        positioning={{
          placement: "bottom-start",
          strategy: "fixed",
          sameWidth: true,
          gutter: 6,
          hideWhenDetached: true,
        }}
        size="sm"
        colorPalette="brand"
        lazyMount
        unmountOnExit
      >
        <Combobox.Control>
          <Combobox.Input
            {...fieldBase}
            focusVisibleRing="none"
            value={value}
            onChange={(event) => {
              const text = event.currentTarget.value.replace(/[^0-9:]/g, "");
              onChange(
                (/^\d{3,4}$/.test(text)
                  ? text.slice(0, 2) + ":" + text.slice(2)
                  : text) || null,
              );
            }}
            placeholder="HH:mm"
            maxLength={5}
            inputMode="numeric"
            autoComplete="off"
          />
        </Combobox.Control>
        <Combobox.Positioner>
          <Combobox.Content
            w="var(--reference-width)"
            p="0"
            overflow="hidden"
            maxH="min(260px, var(--available-height))"
          >
            <Combobox.List
              tabIndex={-1}
              overflowY="auto"
              p="1.5"
              minH="0"
              overscrollBehavior="contain"
            >
              {hours.items.map((hour) => (
                <Combobox.Item
                  key={hour}
                  item={hour}
                  cursor="pointer"
                  py="1.5"
                  color={value === hour ? "text.brand" : "text.primary"}
                >
                  <Combobox.ItemText>{hour}</Combobox.ItemText>
                </Combobox.Item>
              ))}
            </Combobox.List>
            <Flex
              hideBelow="md"
              aria-hidden
              align="center"
              gap="1.5"
              px="3"
              py="2"
              bg="bg.muted"
              color="text.muted"
              fontSize="xs"
              flexShrink={0}
              wrap="wrap"
            >
              <Kbd>↑</Kbd>
              <Kbd>↓</Kbd>
              {t("fields.navigate")}
              <Kbd ms="2">Enter</Kbd>
              {t("fields.choose")}
            </Flex>
          </Combobox.Content>
        </Combobox.Positioner>
      </Combobox.Root>
    </Field>
  );
}
