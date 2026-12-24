import { defineCatalogEntry, editable } from "../catalog";

import { RingProgress as BaseRingProgress } from "./RingProgress";

const RingProgress = editable(BaseRingProgress, {
  value: { min: 0, max: 1, step: 0.01 },
  ariaLabel: "text",
  tone: ["success", "info", "warning", "error", "neutral"],
});

export const ringProgressCatalog = defineCatalogEntry({
  id: "ring-progress",
  name: "Anel de progresso",
  group: "feedback",
  components: ["RingProgress"],
  description: "Mostra a fração concluída de uma operação.",
  example: {
    name: "RingProgress · props",
    render: () => (
      <RingProgress value={0.4} ariaLabel="Envio da campanha" tone="info" />
    ),
  },
  variants: [],
  states: [
    {
      name: "Início",
      render: () => <RingProgress value={0} ariaLabel="Envio" />,
    },
    {
      name: "Concluído",
      render: () => <RingProgress value={1} tone="success" ariaLabel="Envio" />,
    },
  ],
  rules: {
    do: [
      "Passe um valor entre 0 e 1 e identifique a operação no nome acessível.",
    ],
  },
});
