import { Button, SimpleGrid, Stack } from "@chakra-ui/react";
import { EmptyState } from "@/shared/components/ui/EmptyState";
import { Notice } from "@/shared/components/ui/Notice";
import { EntityCardSkeleton } from "@/shared/components/skeletons/EntityCardSkeleton";
import { SectionCardSkeleton } from "@/shared/components/skeletons/SectionCardSkeleton";
import { FilterBarSkeleton } from "@/shared/components/skeletons/FilterBarSkeleton";
import type { CatalogEntry } from "@/shared/components/catalog/entry";

function StateSection() {
  return (
    <>
      <Stack gap={2} mb={4}>
        <Notice title="Aviso">Algo que pede atenção.</Notice>
        <Notice tone="error" title="Erro">
          Algo que parou de funcionar.
        </Notice>
        <Notice
          tone="error"
          title="Com ação"
          action={
            <Button size="sm" flexShrink={0}>
              Reconectar
            </Button>
          }
        >
          Algo que um clique resolve.
        </Notice>
        <Notice tone="info">Uma informação útil.</Notice>
      </Stack>
      <SimpleGrid columns={{ base: 1, md: 2 }} gap={6}>
        <EmptyState
          title="Nenhum dispositivo"
          description="Crie o primeiro para começar a enviar mensagens."
          actionLabel="Adicionar"
          onAction={() => {}}
          size="sm"
        />
        <Stack gap={4}>
          <FilterBarSkeleton />
          <EntityCardSkeleton />
          <SectionCardSkeleton lines={2} />
        </Stack>
      </SimpleGrid>
    </>
  );
}

export default {
  id: "states",
  title: "Estados",
  group: "feedback",
  components: [
    "Notice",
    "EmptyState",
    "FilterBarSkeleton",
    "EntityCardSkeleton",
    "SectionCardSkeleton",
  ],
  description: "Avisos, ausência de resultados e carregamento.",
  rule: "Separe falta de dados de falha na consulta. Ofereça a próxima ação possível.",
  order: 70,
  Preview: StateSection,
} satisfies CatalogEntry;
