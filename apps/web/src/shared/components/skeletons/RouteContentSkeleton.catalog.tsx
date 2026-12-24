import { defineCatalogEntry, editable } from "../catalog";
import { Stack } from "@chakra-ui/react";
import { RouteContentSkeleton } from "./RouteContentSkeleton";

function Demo({ count }: { count: number }) {
  return (
    <Stack gap={4}>
      {Array.from({ length: count }, (_, index) => (
        <RouteContentSkeleton key={index} />
      ))}
    </Stack>
  );
}

const Example = editable(
  Demo,
  { count: { min: 1, max: 12 } },
  { scenario: true },
);

export const routeContentSkeletonCatalog = defineCatalogEntry({
  id: "route-content-skeleton",
  name: "Esqueleto de página",
  group: "feedback",
  components: ["RouteContentSkeleton"],
  description: "Simula o carregamento de página.",
  preview: "block",
  example: {
    name: "RouteContentSkeleton · props",
    render: () => <Example count={1} />,
  },
  variants: [{ name: "Em sequência", render: () => <Example count={2} /> }],
  rules: {
    do: ["Mantenha o mesmo espaço reservado até o conteúdo ficar disponível."],
  },
});
