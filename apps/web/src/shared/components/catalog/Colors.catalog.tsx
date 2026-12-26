import { useState } from "react";
import { useTranslation } from "react-i18next";
import { CopyButton } from "../ui/CopyButton";
import { FilterBar } from "../ui/FilterBar";
import { Box, Button, Flex, Text, SimpleGrid, Stack } from "@chakra-ui/react";
import { colors, semanticTokens } from "@pingo/theme";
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

const sections = Object.keys(semanticTokens.colors);
const palette = tokenPaths(colors);
function ColorsDoc() {
  const { t } = useTranslation("common");
  const [selected, setSelected] = useState(sections[0]);
  const [search, setSearch] = useState("");
  const term = search.trim().toLowerCase();
  const shown = term
    ? [...colorTokens, ...palette].filter(({ path }) =>
        path.toLowerCase().includes(term),
      )
    : colorTokens.filter(({ path }) => path.startsWith(selected + "."));
  return (
    <Stack gap={6}>
      <SimpleGrid columns={{ base: 1, md: 2 }} gap={4}>
        {Object.keys(colors).map((name) => (
          <Box key={name}>
            <Flex overflow="hidden" borderRadius="lg">
              {palette
                .filter(({ path }) => path.startsWith(name + "."))
                .map(({ path }) => (
                  <Box
                    key={path}
                    bg={path}
                    flex={1}
                    minW={0}
                    h={16}
                    position="relative"
                  >
                    <CopyButton
                      value={path}
                      ariaLabel={t("actions.copy") + " " + path}
                      title={path}
                      position="absolute"
                      inset={0}
                      minW={0}
                      w="full"
                      h="full"
                      opacity={0}
                      _hover={{ opacity: 1 }}
                      _focusVisible={{ opacity: 1 }}
                    />
                  </Box>
                ))}
            </Flex>
            <Text
              mt={2}
              fontSize="sm"
              fontWeight="medium"
              textTransform="capitalize"
            >
              {name}
            </Text>
          </Box>
        ))}
      </SimpleGrid>
      <Flex
        wrap="wrap"
        gap={3}
        justify="space-between"
        borderTopWidth="1px"
        borderColor="border.default"
        pt={6}
      >
        <Flex gap={1} wrap="wrap">
          {sections.map((name) => {
            const active = !term && selected === name;
            return (
              <Button
                key={name}
                variant={active ? "subtle" : "ghost"}
                aria-pressed={active}
                onClick={() => {
                  setSearch("");
                  setSelected(name);
                }}
              >
                {name}
              </Button>
            );
          })}
        </Flex>
        <Box w={{ base: "full", md: "16rem" }}>
          <FilterBar
            searchPlaceholder="Filtrar tokens"
            searchValue={search}
            onSearchChange={setSearch}
          />
        </Box>
      </Flex>
      {!shown.length && (
        <Text role="status" color="text.muted">
          Nenhum resultado
        </Text>
      )}
      <SimpleGrid minChildWidth="10rem" gap={4}>
        {shown.map(({ path }) => (
          <Box
            key={path}
            borderWidth="1px"
            borderColor="border.default"
            overflow="hidden"
            borderRadius="xl"
          >
            <Box
              bg={path}
              h={20}
              borderBottomWidth="1px"
              borderColor="border.default"
            />
            <Flex align="center" justify="space-between" gap={1} p={2}>
              <Text textStyle="mono" fontSize="xs" overflowWrap="anywhere">
                {path}
              </Text>
              <CopyButton
                value={path}
                ariaLabel={t("actions.copy") + " " + path}
              />
            </Flex>
          </Box>
        ))}
      </SimpleGrid>
    </Stack>
  );
}

export default {
  Doc: ColorsDoc,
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
