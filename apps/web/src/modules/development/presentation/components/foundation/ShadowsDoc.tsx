import { Box, SimpleGrid, Stack } from "@chakra-ui/react";
import { semanticTokens } from "@pingo/theme";
import { StyleguideLabel } from "../styleguide/StyleguideLabel";
import { tokenPaths } from "./tokenPaths";

const shadowTokens = tokenPaths(semanticTokens.shadows);

export function ShadowsDoc() {
  return (
    <SimpleGrid columns={{ base: 2, md: 4 }} gap={6}>
      {shadowTokens.map(({ path }) => (
        <Stack key={path} gap={2}>
          <Box h={14} borderRadius="lg" bg="bg.elevated" boxShadow={path} />
          <StyleguideLabel>{path}</StyleguideLabel>
        </Stack>
      ))}
    </SimpleGrid>
  );
}
