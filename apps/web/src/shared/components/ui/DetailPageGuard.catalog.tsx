import { defineCatalogEntry, editable } from "../catalog";

import { DetailPageGuard as BaseDetailPageGuard } from "./DetailPageGuard";

const DetailPageGuard = editable(BaseDetailPageGuard, {
  isLoading: false,
  skeletonVariant: ["two-column", "profile", "single"],
  errorMessage: "text",
  notFoundMessage: "text",
});

export const detailPageGuardCatalog = defineCatalogEntry({
  id: "detail-page-guard",
  name: "Estados de detalhe",
  group: "layout",
  components: ["DetailPageGuard"],
  description:
    "Alterna entre carregamento, erro, ausência e conteúdo de um registro.",
  preview: "block",
  example: {
    name: "DetailPageGuard · props",
    render: () => (
      <DetailPageGuard
        entity={{}}
        isLoading={false}
        children="Dispositivo encontrado"
      />
    ),
  },
  variants: [],
  states: [
    {
      name: "Carregando",
      render: () => <DetailPageGuard entity={null} isLoading children={null} />,
    },
    {
      name: "Ausente",
      render: () => (
        <DetailPageGuard entity={null} isLoading={false} children={null} />
      ),
    },
    {
      name: "Erro",
      render: () => (
        <DetailPageGuard
          entity={null}
          error
          isLoading={false}
          children={null}
        />
      ),
    },
  ],
  rules: {
    do: [
      "Use a mesma composição de colunas durante o carregamento e depois dele.",
    ],
  },
});
