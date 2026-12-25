import { useMemo } from "react";
import { Box, Button, Flex, SimpleGrid, Stack, Text } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import type { AccountEventType } from "@pingo/shared-types";
import { CheckboxField } from "@/shared/components/forms/CheckboxField";
import { groupEvents } from "@/modules/webhooks/presentation/utils/webhookForm";

interface EventTypesFieldProps {
  /** The events the account's modules have. */
  options: readonly AccountEventType[];
  value: AccountEventType[];
  onChange: (value: AccountEventType[]) => void;
  error?: string;
}

/** The events a webhook hears, by what they are about; a group goes on or off
 *  in one click. */
export function EventTypesField({
  options,
  value,
  onChange,
  error,
}: EventTypesFieldProps) {
  const { t } = useTranslation("webhooks");
  const groups = useMemo(() => groupEvents(options), [options]);

  return (
    <Stack gap="4" role="group" aria-label={t("form.events")}>
      <Text textStyle="label">{t("form.events")}</Text>
      {groups.map(({ kind, types }) => {
        const others = value.filter((type) => !types.includes(type));
        const isFull = types.every((type) => value.includes(type));
        const label = t(`kinds.${kind}`);
        return (
          <Box key={kind} role="group" aria-label={label}>
            <Flex align="center" justify="space-between" gap="2" mb="2">
              <Text fontSize="xs" fontWeight="600" color="text.secondary">
                {label}
              </Text>
              <Button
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
            </Flex>
            <SimpleGrid columns={{ base: 1, md: 2 }} gap="2.5">
              {types.map((type) => (
                <CheckboxField
                  key={type}
                  label={t(`events.${type}`)}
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
