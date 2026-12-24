import { defineCatalogEntry, editable } from "../catalog";
import { Box } from "@chakra-ui/react";
import { NavCount as BaseNavCount } from "./NavCount";

const NavCount = editable(BaseNavCount, { count: { min: 1, max: 999 } });

export const navCountCatalog = defineCatalogEntry({
  id: "nav-count",
  name: "Contador de navegação",
  group: "navigation",
  components: ["NavCount"],
  description: "Indica quantos itens aguardam atenção no menu.",
  example: {
    name: "NavCount · props",
    render: () => (
      <Box position="relative" bg="bg.backdrop" boxSize={12} borderRadius="md">
        <NavCount count={12} />
      </Box>
    ),
  },
  variants: [],
  rules: {
    do: ["Inclua a quantidade no nome acessível do item de navegação."],
  },
});
