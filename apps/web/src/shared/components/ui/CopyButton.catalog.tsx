import { defineCatalogEntry, editable } from "../catalog";

import { CopyButton as BaseCopyButton } from "./CopyButton";

const CopyButton = editable(BaseCopyButton, {
  value: "text",
  ariaLabel: "text",
  disabled: false,
});

export const copyButtonCatalog = defineCatalogEntry({
  id: "copy-button",
  name: "Botão de cópia",
  group: "actions",
  components: ["CopyButton"],
  description: "Copia um valor sem ocupar espaço com um rótulo visível.",
  example: {
    name: "CopyButton · props",
    render: () => <CopyButton value="Pingo" ariaLabel="Copiar nome" />,
  },
  variants: [],
  states: [
    {
      name: "Indisponível",
      render: () => <CopyButton value="" ariaLabel="Copiar nome" disabled />,
    },
  ],
  rules: { do: ["Diga o que será copiado no nome acessível."] },
});
