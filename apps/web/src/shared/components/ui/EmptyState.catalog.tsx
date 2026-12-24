import { defineCatalogEntry, editable } from "../catalog";

import { EmptyState as BaseEmptyState } from "./EmptyState";

const EmptyState = editable(BaseEmptyState, {
  title: "text",
  description: "text",
  actionLabel: "text",
  actionDisabled: false,
  size: ["sm", "md", "lg"],
});

export const emptyStateCatalog = defineCatalogEntry({
  id: "empty-state",
  name: "Estado vazio",
  group: "feedback",
  components: ["EmptyState"],
  description: "Explica por que a lista está vazia e indica o próximo passo.",
  preview: "block",
  example: {
    name: "EmptyState · props",
    render: () => (
      <EmptyState
        title="Nenhum dispositivo"
        description="Conecte um número para começar."
        actionLabel="Conectar"
        onAction={() => undefined}
        size="md"
      />
    ),
  },
  variants: [
    {
      name: "Compacto",
      render: () => (
        <EmptyState
          size="sm"
          title="Nenhum resultado"
          description="Tente outro termo."
        />
      ),
    },
  ],
  rules: { do: ["Diferencie o primeiro acesso de uma busca sem resultados."] },
});
