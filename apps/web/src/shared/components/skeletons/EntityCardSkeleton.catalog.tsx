import { defineCatalogEntry, editable } from "../catalog";
import { Stack } from "@chakra-ui/react";
import { EntityCardSkeleton } from "./EntityCardSkeleton";

function Demo({ count }: { count: number }) {
  return (
    <Stack gap={4}>
      {Array.from({ length: count }, (_, index) => (
        <EntityCardSkeleton key={index} />
      ))}
    </Stack>
  );
}

const Example = editable(
  Demo,
  { count: { min: 1, max: 12 } },
  { scenario: true },
);

export const entityCardSkeletonCatalog = defineCatalogEntry({
  id: "entity-card-skeleton",
  name: "Esqueleto de cartão",
  group: "feedback",
  components: ["EntityCardSkeleton"],
  description: "Simula o carregamento de cartão.",
  preview: "block",
  example: {
    name: "EntityCardSkeleton · props",
    render: () => <Example count={1} />,
  },
  variants: [{ name: "Em sequência", render: () => <Example count={2} /> }],
  rules: {
    do: ["Mantenha o mesmo espaço reservado até o conteúdo ficar disponível."],
  },
});
