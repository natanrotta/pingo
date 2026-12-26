import { memo, useState } from "react";
import { Box, Button, Flex, Stack, Text } from "@chakra-ui/react";
import { FormField } from "@/shared/components/forms/FormField";
import type { CatalogScalar } from "@/shared/components/catalog/entry";
import { useGuideText } from "../../hooks/useGuideText";

interface FieldProps {
  name: string;
  field: CatalogScalar;
  value: unknown;
  onEdit: (name: string, value: string | boolean | number | undefined) => void;
}

export const PropertyField = memo(function PropertyField({
  name,
  field,
  value,
  onEdit,
}: FieldProps) {
  const change = (next: string | boolean | number | undefined) =>
    onEdit(name, next);
  const t = useGuideText();
  const [draft, setDraft] = useState<string>();
  if (typeof field === "boolean") {
    const checked = Boolean(value ?? field);
    return (
      <Button
        size="sm"
        variant={checked ? "subtle" : "outline"}
        aria-pressed={checked}
        color={checked ? "text.brand" : "text.secondary"}
        bg={checked ? "bg.brand.subtle" : undefined}
        onClick={() => change(!checked)}
      >
        {name}
      </Button>
    );
  }
  if (field === "text") {
    const text = Array.isArray(value)
      ? value.find((item) => typeof item === "string")
      : value;
    if (text != null && typeof text !== "string" && typeof text !== "number")
      return null;
    return (
      <Box flex="1 1 13rem" minW={0}>
        <FormField
          minH={10}
          fontSize="md"
          boxShadow="shadow.control"
          label={name}
          value={String(text ?? "")}
          placeholder={t("defaultValue")}
          onChange={change}
        />
      </Box>
    );
  }
  if ("min" in field) {
    return (
      <Box flex="1 1 9rem" minW={0}>
        <FormField
          type="number"
          minH={10}
          fontSize="md"
          boxShadow="shadow.control"
          label={name}
          value={draft ?? String(value ?? "")}
          placeholder={t("defaultValue")}
          min={field.min}
          max={field.max}
          step={field.step ?? 1}
          onBlur={() => setDraft(undefined)}
          onChange={(raw) => {
            if (!raw) {
              setDraft("");
              return change(undefined);
            }
            const n = field.step ? Number(raw) : Math.round(Number(raw));
            if (!Number.isFinite(n)) return;
            const bounded = Math.min(field.max, Math.max(field.min, n));
            setDraft(raw === String(bounded) ? undefined : raw);
            change(bounded);
          }}
        />
      </Box>
    );
  }
  return (
    <Stack gap={1.5} role="group" aria-label={name} minW={0}>
      <Text fontSize="xs" fontWeight="medium">
        {name}
      </Text>
      <Flex
        wrap="wrap"
        gap={1}
        borderWidth="1px"
        borderColor="border.default"
        borderRadius="md"
        p={1}
      >
        {field.map((option) => (
          <Button
            key={option}
            size="xs"
            px={2}
            aria-pressed={option === value}
            variant="ghost"
            color={option === value ? "text.brand" : "text.secondary"}
            bg={option === value ? "bg.brand.subtle" : undefined}
            onClick={() => change(option)}
          >
            {/^#[a-f0-9]{6}$/i.test(option) ? (
              <Box
                as="span"
                aria-label={option}
                role="img"
                title={option}
                boxSize={4}
                bg={option}
                borderRadius="full"
                outline={option === value ? "2px solid" : undefined}
                outlineColor="border.focus"
                outlineOffset="2px"
              />
            ) : (
              option
            )}
          </Button>
        ))}
      </Flex>
    </Stack>
  );
});
