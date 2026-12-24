import { defineCatalogEntry, editable } from "../catalog";

import { SectionCardSkeleton as BaseSectionCardSkeleton } from "./SectionCardSkeleton";

const SectionCardSkeleton = editable(BaseSectionCardSkeleton, {
  lines: { min: 1, max: 12 },
});

export const sectionCardSkeletonCatalog = defineCatalogEntry({
  id: "section-card-skeleton",
  name: "Esqueleto de seção",
  group: "feedback",
  components: ["SectionCardSkeleton"],
  description: "Reserva o espaço de seção durante o carregamento.",
  preview: "block",
  example: {
    name: "SectionCardSkeleton · props",
    render: () => <SectionCardSkeleton lines={3} />,
  },
  variants: [
    { name: "Curta", render: () => <SectionCardSkeleton lines={1} /> },
  ],
  rules: {
    do: ["Aproxime a disposição do conteúdo final para reduzir deslocamentos."],
  },
});
