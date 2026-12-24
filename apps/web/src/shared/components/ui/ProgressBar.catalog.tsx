import { defineCatalogEntry, editable } from "../catalog";

import { ProgressBar as BaseProgressBar } from "./ProgressBar";

const ProgressBar = editable(BaseProgressBar, {
  value: { min: 0, max: 1, step: 0.01 },
  ariaLabel: "text",
  tone: ["info", "success"],
});

export const progressBarCatalog = defineCatalogEntry({
  id: "progress-bar",
  name: "Barra de progresso",
  group: "feedback",
  components: ["ProgressBar"],
  description: "Mostra a fração concluída de uma operação.",
  preview: "block",
  example: {
    name: "ProgressBar · props",
    render: () => (
      <ProgressBar value={0.4} ariaLabel="Envio da campanha" tone="info" />
    ),
  },
  variants: [],
  states: [
    {
      name: "Início",
      render: () => <ProgressBar value={0} ariaLabel="Envio" />,
    },
    {
      name: "Concluído",
      render: () => <ProgressBar value={1} tone="success" ariaLabel="Envio" />,
    },
  ],
  rules: {
    do: [
      "Passe um valor entre 0 e 1 e identifique a operação no nome acessível.",
    ],
  },
});
