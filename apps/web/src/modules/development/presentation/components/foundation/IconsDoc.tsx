import { useMemo, useState } from "react";
import { Box, Input, Icon, SimpleGrid, Text } from "@chakra-ui/react";
import * as icons from "@/shared/components/icons";
import { DocSection } from "../DocSection";

const ICONS = Object.entries(icons).filter(
  ([name, value]) =>
    /^(Fi|Lu)[A-Z]/.test(name) &&
    (typeof value === "function" || typeof value === "object"),
) as [string, icons.IconType][];

export function IconsDoc() {
  const [search, setSearch] = useState("");
  const shown = useMemo(
    () =>
      ICONS.filter(([name]) =>
        name.toLowerCase().includes(search.toLowerCase()),
      ),
    [search],
  );
  return (
    <DocSection
      id="icons"
      title={`Ícones (${ICONS.length})`}
      description="Importe sempre de @/shared/components/icons."
    >
      <Box mb={4} maxW="320px">
        <Input
          type="search"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          aria-label="Buscar ícone"
          placeholder="Buscar ícone…"
        />
      </Box>
      {!shown.length && (
        <Text role="status" color="text.muted">
          Nenhum ícone encontrado
        </Text>
      )}
      <SimpleGrid columns={{ base: 3, md: 6, lg: 8 }} gap={3}>
        {shown.map(([name, IconComponent]) => (
          <Box
            key={name}
            borderWidth="1px"
            borderColor="border.subtle"
            borderRadius="lg"
            p={3}
            textAlign="center"
            bg="bg.surface"
          >
            <Icon as={IconComponent} boxSize={5} color="text.primary" />
            <Text
              mt={2}
              fontSize="2xs"
              fontFamily="mono"
              color="text.muted"
              overflowWrap="anywhere"
            >
              {name}
            </Text>
          </Box>
        ))}
      </SimpleGrid>
    </DocSection>
  );
}
