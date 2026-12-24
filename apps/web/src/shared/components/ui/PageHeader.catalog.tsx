import { defineCatalogEntry, editable } from "../catalog";
import { FiGrid } from "../icons";
import { PageHeader as BasePageHeader } from "./PageHeader";

const PageHeader = editable(BasePageHeader, {
  title: "text",
  description: "text",
  count: { min: 0, max: 9999 },
});

export const pageHeaderCatalog = defineCatalogEntry({
  id: "page-header",
  name: "Cabeçalho de página",
  group: "layout",
  components: ["PageHeader"],
  description: "Apresenta o título e as ações de uma tela.",
  preview: "block",
  example: {
    name: "PageHeader · props",
    render: () => (
      <PageHeader
        title="Dispositivos"
        description="Números e contas conectados."
        count={3}
        icon={FiGrid}
      />
    ),
  },
  variants: [
    { name: "Simples", render: () => <PageHeader title="Configurações" /> },
  ],
  rules: { do: ["Use um título curto e uma descrição complementar."] },
});
