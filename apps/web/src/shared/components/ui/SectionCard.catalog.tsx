import { defineCatalogEntry, editable } from "../catalog";

import { SectionCard as BaseSectionCard } from "./SectionCard";

const SectionCard = editable(BaseSectionCard, {
  children: "text",
  variant: ["default", "sunken"],
  isInteractive: false,
});

export const sectionCardCatalog = defineCatalogEntry({
  id: "section-card",
  name: "Cartão de seção",
  group: "layout",
  components: ["SectionCard"],
  description: "Agrupa conteúdo em uma superfície com bordas.",
  preview: "block",
  example: {
    name: "SectionCard · props",
    render: () => <SectionCard variant="default" children="Dados da conexão" />,
  },
  variants: [
    {
      name: "Rebaixado",
      render: () => (
        <SectionCard variant="sunken" children="Histórico de alterações" />
      ),
    },
  ],
  rules: { do: ["Use a opção sunken para rebaixar a superfície."] },
});
