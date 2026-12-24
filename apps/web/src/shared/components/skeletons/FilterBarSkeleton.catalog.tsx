import { defineCatalogEntry, editable } from "../catalog";
import { Stack } from "@chakra-ui/react";
import { FilterBarSkeleton } from "./FilterBarSkeleton";

function Demo({ count }: { count: number }) {
  return (
    <Stack gap={4}>
      {Array.from({ length: count }, (_, index) => (
        <FilterBarSkeleton key={index} />
      ))}
    </Stack>
  );
}

const Example = editable(
  Demo,
  { count: { min: 1, max: 12 } },
  { scenario: true },
);

export const filterBarSkeletonCatalog = defineCatalogEntry({
  id: "filter-bar-skeleton",
  name: "Esqueleto de filtro",
  group: "feedback",
  components: ["FilterBarSkeleton"],
  description: "Simula o carregamento de filtro.",
  preview: "block",
  example: {
    name: "FilterBarSkeleton · props",
    render: () => <Example count={1} />,
  },
  variants: [{ name: "Em sequência", render: () => <Example count={2} /> }],
  rules: {
    do: ["Mantenha o mesmo espaço reservado até o conteúdo ficar disponível."],
  },
});
