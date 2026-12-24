import { defineCatalogEntry, editable } from "../catalog";

import { CountBadge as BaseCountBadge } from "./CountBadge";

const CountBadge = editable(BaseCountBadge, {
  count: { min: 0, max: 5000 },
  max: { min: 1, max: 999 },
  variant: ["solid", "subtle"],
});

export const countBadgeCatalog = defineCatalogEntry({
  id: "count-badge",
  name: "Contador",
  group: "data",
  components: ["CountBadge"],
  description: "Resume a quantidade de itens de uma lista ou categoria.",
  example: {
    name: "CountBadge · props",
    render: () => <CountBadge count={12} max={99} variant="solid" />,
  },
  variants: [
    {
      name: "Discreto",
      render: () => <CountBadge count={3} variant="subtle" />,
    },
    {
      name: "Acima do limite",
      render: () => <CountBadge count={120} max={99} />,
    },
  ],
  rules: { do: ["Use max para reservar espaço em listas com muitos itens."] },
});
