import { defineCatalogEntry, editable } from "../catalog";

import { CopyField as BaseCopyField } from "./CopyField";

const CopyField = editable(BaseCopyField, {
  value: "text",
  displayValue: "text",
  label: "text",
  copyLabel: "text",
  isMono: true,
  size: ["sm", "md"],
});

export const copyFieldCatalog = defineCatalogEntry({
  id: "copy-field",
  name: "Campo de cópia",
  group: "data",
  components: ["CopyField"],
  description: "Apresenta um endereço ou identificador com botão de cópia.",
  preview: "block",
  example: {
    name: "CopyField · props",
    render: () => (
      <CopyField
        label="URL do webhook"
        value="https://example.com/webhooks/vendas"
        copyLabel="Copiar URL"
      />
    ),
  },
  variants: [
    {
      name: "Abreviado",
      render: () => (
        <CopyField
          size="sm"
          value="pgo_ab12cd34"
          displayValue="pgo_ab…34"
          copyLabel="Copiar código"
        />
      ),
    },
  ],
  rules: {
    do: ["Quando abreviar a exibição, mantenha o valor integral em value."],
  },
});
