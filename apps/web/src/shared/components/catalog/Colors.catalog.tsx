import { Box, SimpleGrid, Stack } from "@chakra-ui/react";
import { semanticTokens } from "@pingo/theme";
import { StyleguideLabel } from "@/shared/components/catalog/StyleguideLabel";
import type { CatalogEntry } from "@/shared/components/catalog/entry";

import { tokenPaths } from "./tokenPaths";
const colorTokens = tokenPaths(semanticTokens.colors);
function ColorSection() {
  return (
    <>
      <SimpleGrid columns={{ base: 2, md: 4, xl: 6 }} gap={3}>
        {colorTokens.map(({ path }) => (
          <Stack key={path} gap={1}>
            <Box
              h={10}
              borderRadius="md"
              bg={path}
              borderWidth="1px"
              borderColor="border.subtle"
            />
            <StyleguideLabel>{path}</StyleguideLabel>
          </Stack>
        ))}
      </SimpleGrid>
    </>
  );
}

export default {
  id: "colors",
  title: "Cores semânticas",
  group: "fundamentos",
  components: ["Cores"],
  description:
    "Tokens semânticos do tema para fundos, textos, estados e conversas.",
  rule: "Escolha pelo papel da cor e confira o contraste nos dois temas.",
  order: 10,
  Preview: ColorSection,
} satisfies CatalogEntry;
