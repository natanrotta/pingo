import { useGuideText } from "../../hooks/useGuideText";
import { Box, Code, Flex, Icon, Stack, Text } from "@chakra-ui/react";
import { FiCheck, FiX, type IconType } from "@/shared/components/icons";
import type { CatalogEntry } from "@/shared/components/catalog/entry";

interface RuleGroupProps {
  title: string;
  items: readonly string[];
  icon: IconType;
  tone: string;
}

function RuleGroup({ title, items, icon, tone }: RuleGroupProps) {
  return (
    <Box>
      <Text textStyle="label" color="text.primary" mb={2}>
        {title}
      </Text>
      <Stack as="ul" gap={2.5}>
        {items.map((item) => (
          <Flex
            as="li"
            key={item}
            gap={2}
            align="flex-start"
            listStyleType="none"
          >
            <Icon
              as={icon}
              boxSize={3.5}
              color={tone}
              mt="3px"
              flexShrink={0}
            />
            <Text fontSize="md" color="text.secondary">
              {item}
            </Text>
          </Flex>
        ))}
      </Stack>
    </Box>
  );
}

export function RulesAside({ entry }: { entry: CatalogEntry }) {
  const t = useGuideText();
  return (
    <Stack
      as="aside"
      gap={5}
      p={5}
      borderWidth="1px"
      borderColor="border.default"
      borderRadius="xl"
      bg="bg.surface"
      boxShadow="shadow.card"
    >
      <Text textStyle="overline" color="text.muted">
        {t("rules")}
      </Text>
      <RuleGroup
        title={t("do")}
        items={[entry.rule]}
        icon={FiCheck}
        tone="status.success.fg"
      />
      {entry.avoid?.length ? (
        <RuleGroup
          title={t("avoid")}
          items={[entry.avoid]}
          icon={FiX}
          tone="status.error.fg"
        />
      ) : null}
      <Box pt={4} borderTopWidth="1px" borderColor="border.default">
        <Text textStyle="label" color="text.primary" mb={2}>
          {t("components")}
        </Text>
        <Flex gap={1.5} wrap="wrap">
          {entry.components.map((name) => (
            <Code key={name} size="sm" variant="surface">
              {name}
            </Code>
          ))}
        </Flex>
      </Box>
    </Stack>
  );
}
