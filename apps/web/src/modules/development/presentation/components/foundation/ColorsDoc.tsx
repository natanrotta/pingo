import { useState } from "react";
import {
  Box,
  Input,
  Flex,
  SimpleGrid,
  Stack,
  Text,
  chakra,
} from "@chakra-ui/react";
import { colors, semanticTokens } from "@pingo/theme";
import { useGuideText } from "../../hooks/useGuideText";
import { TokenSwatch } from "./TokenSwatch";

type TokenTree = { [key: string]: TokenTree | { value: unknown } };

function flatten(tree: TokenTree, prefix: string): string[] {
  return Object.entries(tree).flatMap(([key, node]) => {
    const token = key === "DEFAULT" ? prefix : prefix + "." + key;
    return "value" in node ? [token] : flatten(node as TokenTree, token);
  });
}

const groups = Object.keys(semanticTokens.colors);
const tokens = semanticTokens.colors as unknown as TokenTree;
const palettes = Object.entries(colors).flatMap(([name, steps]) =>
  Object.keys(steps).map((step) => name + "." + step),
);
const sections = [
  ...groups.map((id) => ({
    id: id === "bg" ? "backgrounds" : id,
    items: flatten(tokens[id] as TokenTree, id),
  })),
  { id: "palette", items: palettes },
];

export function ColorsDoc() {
  const t = useGuideText();
  const [selected, setSelected] = useState(sections[0]);
  const [search, setSearch] = useState("");
  const term = search.trim().toLowerCase();
  const shown = term
    ? sections.flatMap((section) =>
        section.items.filter((token) => token.toLowerCase().includes(term)),
      )
    : selected.items;
  return (
    <Stack gap={6}>
      <SimpleGrid columns={{ base: 1, md: 2 }} gap={4}>
        {Object.entries(colors).map(([name, steps]) => (
          <Box key={name}>
            <Flex overflow="hidden" borderRadius="lg">
              {Object.keys(steps).map((step) => (
                <TokenSwatch key={step} token={name + "." + step} compact />
              ))}
            </Flex>
            <Flex justify="space-between" mt={2} align="center">
              <Text
                fontSize="sm"
                fontWeight="medium"
                textTransform="capitalize"
              >
                {name}
              </Text>
              <Text color="text.muted" fontSize="xs" fontFamily="mono">
                {Object.keys(steps)[0]} – {Object.keys(steps).slice(-1)[0]}
              </Text>
            </Flex>
          </Box>
        ))}
      </SimpleGrid>
      <Flex
        wrap="wrap"
        align="center"
        gap={3}
        justify="space-between"
        borderTopWidth="1px"
        borderColor="border.default"
        pt={6}
      >
        <Flex gap={1} flexWrap="wrap">
          {sections.map((section) => {
            const active = !term && selected === section;
            return (
              <chakra.button
                key={section.id}
                type="button"
                px={3}
                minH={{ base: 11, lg: 9 }}
                borderRadius="md"
                fontSize="sm"
                fontWeight="medium"
                aria-pressed={active}
                color={active ? "text.brand" : "text.secondary"}
                bg={active ? "bg.brand.subtle" : undefined}
                _hover={{ bg: "bg.hover" }}
                onClick={() => {
                  setSearch("");
                  setSelected(section);
                }}
              >
                {t(section.id, { defaultValue: section.id })}
              </chakra.button>
            );
          })}
        </Flex>
        <Box w={{ base: "full", md: "16rem" }}>
          <Input
            type="search"
            value={search}
            placeholder={t("colorSearch")}
            aria-label={t("colorSearch")}
            onChange={(event) => setSearch(event.target.value)}
          />
        </Box>
      </Flex>
      {shown.length ? (
        <SimpleGrid minChildWidth={{ base: "8.5rem", md: "12rem" }} gap={4}>
          {shown.map((token) => (
            <TokenSwatch key={token} token={token} />
          ))}
        </SimpleGrid>
      ) : (
        <Text role="status" color="text.muted">
          {t("empty")}
        </Text>
      )}
    </Stack>
  );
}
