import { Box, SimpleGrid, Stack } from "@chakra-ui/react";
import { semanticTokens } from "@pingo/theme";
import { StyleguideLabel } from "@/shared/components/catalog/StyleguideLabel";
import type { CatalogEntry } from "@/shared/components/catalog/entry";

import { tokenPaths } from "./tokenPaths";
const shadowTokens = tokenPaths(semanticTokens.shadows);
function ShadowSection() {
  return (
    <>
      <SimpleGrid columns={{ base: 2, md: 4 }} gap={6}>
        {shadowTokens.map(({ path }) => (
          <Stack key={path} gap={2}>
            <Box h={14} borderRadius="lg" bg="bg.elevated" boxShadow={path} />
            <StyleguideLabel>{path}</StyleguideLabel>
          </Stack>
        ))}
      </SimpleGrid>
    </>
  );
}

export default {
  id: "shadows",
  title: "Sombras",
  group: "fundamentos",
  components: ["Sombras"],
  description: "Níveis de elevação das superfícies do painel.",
  rule: "Combine cada sombra com o fundo da superfície correspondente.",
  order: 20,
  Preview: ShadowSection,
} satisfies CatalogEntry;
