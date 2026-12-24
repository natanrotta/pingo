import { defineCatalogEntry, editable } from "../catalog";

import { InfoRow as BaseInfoRow } from "./InfoRow";

const InfoRow = editable(BaseInfoRow, {
  label: "text",
  value: "text",
  isMono: false,
});

export const infoRowCatalog = defineCatalogEntry({
  id: "info-row",
  name: "Linha de informação",
  group: "data",
  components: ["InfoRow"],
  description: "Mostra um par de rótulo e valor.",
  preview: "block",
  example: {
    name: "InfoRow · props",
    render: () => <InfoRow label="Canal" value="WhatsApp" />,
  },
  variants: [
    {
      name: "Identificador",
      render: () => <InfoRow label="ID" value="dev_25a9" isMono />,
    },
  ],
  rules: {
    do: ["Escolha isMono para dados que se conferem caractere a caractere."],
  },
});
