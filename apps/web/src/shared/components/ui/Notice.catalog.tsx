import { defineCatalogEntry, editable } from "../catalog";

import { Notice as BaseNotice } from "./Notice";

const Notice = editable(BaseNotice, {
  title: "text",
  children: "text",
  tone: ["warning", "error", "info"],
});

export const noticeCatalog = defineCatalogEntry({
  id: "notice",
  name: "Aviso",
  group: "feedback",
  components: ["Notice"],
  description: "Explica uma condição importante junto ao conteúdo afetado.",
  preview: "block",
  example: {
    name: "Notice · props",
    render: () => (
      <Notice
        tone="warning"
        title="Atenção"
        children="Você está perto do limite de envios."
      />
    ),
  },
  variants: [
    {
      name: "Informação",
      render: () => <Notice tone="info" children="O envio começa às 10h." />,
    },
    {
      name: "Erro",
      render: () => (
        <Notice
          tone="error"
          title="Falha de conexão"
          children="Confira sua internet e tente novamente."
        />
      ),
    },
  ],
  rules: { do: ["Ofereça uma ação quando ela resolver o problema."] },
});
