import { defineCatalogEntry, editable } from "../catalog";

import { DetailPageSkeleton as BaseDetailPageSkeleton } from "./DetailPageSkeleton";

const DetailPageSkeleton = editable(BaseDetailPageSkeleton, {
  variant: ["single", "two-column", "profile"],
});

export const detailPageSkeletonCatalog = defineCatalogEntry({
  id: "detail-page-skeleton",
  name: "Esqueleto de detalhe",
  group: "feedback",
  components: ["DetailPageSkeleton"],
  description: "Reserva o espaço de detalhe durante o carregamento.",
  preview: "block",
  example: {
    name: "DetailPageSkeleton · props",
    render: () => <DetailPageSkeleton variant="single" />,
  },
  variants: [
    { name: "Perfil", render: () => <DetailPageSkeleton variant="profile" /> },
    {
      name: "Duas colunas",
      render: () => <DetailPageSkeleton variant="two-column" />,
    },
  ],
  rules: {
    do: ["Aproxime a disposição do conteúdo final para reduzir deslocamentos."],
  },
});
