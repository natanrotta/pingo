import { useMemo } from "react";
import { Box, Button, SimpleGrid, Stack, Text } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import type { AccountEventType } from "@pingo/shared-types";
import { CheckboxField } from "@/shared/components/forms/CheckboxField";
import { OptionGroupHeader } from "@/shared/components/forms/OptionGroupHeader";
import { groupEvents } from "@/shared/utils/accountEvents";

interface EventTypesFieldProps<Type extends AccountEventType> {
  /** The events the account's modules have. */
  options: readonly Type[];
  value: readonly Type[];
  onChange: (value: Type[]) => void;
  labels?: Partial<Record<Type, string>>;
  error?: string;
}

/** The events a webhook or an agent hears, by what they are about; a group
 *  goes on or off in one click. */
export function EventTypesField<Type extends AccountEventType>({
  options,
  value,
  onChange,
  labels,
  error,
}: EventTypesFieldProps<Type>) {
  const { t } = useTranslation("webhooks");
  const groups = useMemo(() => groupEvents(options), [options]);

  return (
    <Stack gap="4" role="group" aria-label={t("form.events")}>
      <Text textStyle="label">{t("form.events")}</Text>
      {groups.map(({ kind, types }) => {
        const others = value.filter((type) => !types.includes(type));
        const selected = value.length - others.length;
        const isFull = selected === types.length;
        const label = t(`kinds.${kind}`);
        return (
          <Box key={kind} role="group" aria-label={label}>
            <OptionGroupHeader label={label}>
              <Text
                fontSize="xs"
                color="text.muted"
                fontVariantNumeric="tabular-nums"
                whiteSpace="nowrap"
              >
                {t("form.selected", { selected, total: types.length })}
              </Text>
              <Button
                ms="auto"
                variant="ghost"
                size="xs"
                onClick={() =>
                  onChange(isFull ? others : [...others, ...types])
                }
                aria-label={t(isFull ? "form.clearGroup" : "form.allOfGroup", {
                  group: label,
                })}
              >
                {t(isFull ? "form.clear" : "form.all")}
              </Button>
            </OptionGroupHeader>
            <SimpleGrid
              columns={{ base: 1, md: 2 }}
              gap="2.5"
              mt="3"
              css={{ "& *": { scrollMarginTop: "12" } }}
            >
              {types.map((type) => (
                <CheckboxField
                  key={type}
                  label={labels?.[type] ?? t(`events.${type}`)}
                  checked={value.includes(type)}
                  onChange={(isOn) =>
                    onChange(
                      isOn
                        ? [...value, type]
                        : value.filter((item) => item !== type),
                    )
                  }
                />
              ))}
            </SimpleGrid>
          </Box>
        );
      })}
      {error ? (
        <Text role="alert" fontSize="xs" color="status.error.fg">
          {error}
        </Text>
      ) : null}
    </Stack>
  );
}
