import { Box, SimpleGrid, Text } from "@chakra-ui/react";
import { ColorModeToggle } from "@/shared/components/ui/ColorModeToggle";
import { DocSection } from "../DocSection";

const SURFACES = [
  "bg.canvas",
  "bg.surface",
  "bg.elevated",
  "bg.sunken",
  "bg.muted",
] as const;

export function ThemeDoc() {
  return (
    <>
      <DocSection
        id="mode"
        title="Modo"
        description="Alterne o tema para conferir as superfícies em cada modo."
      >
        <ColorModeToggle />
      </DocSection>
      <DocSection id="surfaces" title="Superfícies">
        <SimpleGrid columns={{ base: 2, md: 5 }} gap={3}>
          {SURFACES.map((surface) => (
            <Box
              key={surface}
              bg={surface}
              borderWidth="1px"
              borderColor="border.default"
              borderRadius="lg"
              p={4}
              minH={20}
            >
              <Text fontFamily="mono" fontSize="xs" color="text.secondary">
                {surface}
              </Text>
            </Box>
          ))}
        </SimpleGrid>
      </DocSection>
    </>
  );
}
