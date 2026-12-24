import { defineCatalogEntry, editable } from "../catalog";

import { Panel as BasePanel } from "./Panel";

const Panel = editable(BasePanel, {
  title: "text",
  description: "text",
  children: "text",
});

export const panelCatalog = defineCatalogEntry({
  id: "panel",
  name: "Painel",
  group: "layout",
  components: ["Panel"],
  description: "Reúne título, descrição e conteúdo de uma seção.",
  preview: "block",
  example: {
    name: "Panel · props",
    render: () => (
      <Panel
        title="Contatos"
        description="Última importação"
        children="42 contatos adicionados."
      />
    ),
  },
  variants: [
    {
      name: "Sem descrição",
      render: () => <Panel title="Campanhas" children="3 envios agendados." />,
    },
  ],
  rules: { do: ["Coloque as ações da seção junto do título."] },
});
