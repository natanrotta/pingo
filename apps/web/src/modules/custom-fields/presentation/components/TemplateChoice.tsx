import { useRef } from "react";
import { Box, chakra, Flex, Icon, Text } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import type { CustomFieldTemplate } from "@/modules/custom-fields/domain/entities/CustomField";
import { FiCheck } from "@/shared/components/icons";
import { usePopIn } from "@/shared/lib/motion";

export function TemplateChoice({
  template,
  selected,
  full,
  onToggle,
}: {
  template: CustomFieldTemplate;
  selected: boolean;
  full: boolean;
  onToggle: () => void;
}) {
  const { t } = useTranslation("customFields");
  const check = useRef<HTMLDivElement>(null);
  usePopIn(check, selected);
  const labels = template.fields.map((field) => field.label).join(" · ");
  return (
    <chakra.button
      type="button"
      role="checkbox"
      aria-checked={selected}
      aria-label={template.name}
      disabled={full && !selected}
      onClick={onToggle}
      display="flex"
      alignItems="center"
      gap="3"
      w="full"
      p="3"
      borderRadius="lg"
      textAlign="start"
      borderWidth="1px"
      borderColor={selected ? "border.brand" : "border.subtle"}
      bg={selected ? "bg.brand.subtle" : "bg.surface"}
      transition="background-color 150ms ease, border-color 150ms ease"
      _hover={{ borderColor: selected ? "border.brand" : "border.strong" }}
      _focusVisible={{ outline: "none", boxShadow: "input-focus" }}
      _disabled={{ opacity: 0.5, cursor: "not-allowed" }}
    >
      <Flex
        ref={check}
        flexShrink={0}
        boxSize="4"
        borderRadius="sm"
        borderWidth="1px"
        align="center"
        justify="center"
        bg={selected ? "bg.brand.solid" : "bg.surface"}
        borderColor={selected ? "border.brand" : "border.strong"}
      >
        {selected ? (
          <Icon boxSize="3.5" color="text.onBrand" aria-hidden>
            <FiCheck />
          </Icon>
        ) : null}
      </Flex>
      <Box flex="1" minW={0}>
        <Flex align="baseline" justify="space-between" gap="2">
          <Text
            fontSize="sm"
            fontWeight="semibold"
            color="text.primary"
            truncate
          >
            {template.name}
          </Text>
          <Text fontSize="xs" color="text.muted" flexShrink={0}>
            {t("fields.count", { count: template.fields.length })}
          </Text>
        </Flex>
        {template.description ? (
          <Text fontSize="xs" color="text.secondary" truncate>
            {template.description}
          </Text>
        ) : null}
        <Text
          fontSize="xs"
          color="text.muted"
          lineClamp={selected ? 3 : 1}
          title={labels}
        >
          {labels}
        </Text>
      </Box>
    </chakra.button>
  );
}
