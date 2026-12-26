import { Code, Flex, Stack, Text } from "@chakra-ui/react";
import { textStyles } from "@pingo/theme";
import type { CatalogEntry } from "@/shared/components/catalog/entry";

const textStyleNames = Object.keys(textStyles);
function TypographySection() {
  return (
    <>
      <Stack gap={3}>
        {textStyleNames.map((name) => (
          <Flex key={name} gap={4} align="baseline" wrap="wrap">
            <Code minW="120px">{name}</Code>
            <Text textStyle={name}>Pingo — gateway de mensagens</Text>
          </Flex>
        ))}
      </Stack>
    </>
  );
}

export default {
  id: "typography",
  title: "Tipografia",
  group: "fundamentos",
  components: ["Tipografia"],
  description: "Use textStyle para manter a hierarquia e a escala do tema.",
  rule: "Confira a leitura nos três tamanhos de texto do painel.",
  order: 0,
  Preview: TypographySection,
} satisfies CatalogEntry;
