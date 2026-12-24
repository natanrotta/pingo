import { defineCatalogEntry, editable } from "../catalog";
import { FiCheck, FiX } from "../icons";
import { ToneTile as BaseToneTile } from "./ToneTile";

const ToneTile = editable(BaseToneTile, {
  tone: ["success", "info", "warning", "error", "neutral"],
});

export const toneTileCatalog = defineCatalogEntry({
  id: "tone-tile",
  name: "Ícone de status",
  group: "feedback",
  components: ["ToneTile"],
  description: "Aplica a cor do estado ao fundo e ao símbolo.",
  example: {
    name: "ToneTile · props",
    render: () => <ToneTile icon={FiCheck} tone="success" />,
  },
  variants: [
    { name: "Erro", render: () => <ToneTile icon={FiX} tone="error" /> },
  ],
  rules: { do: ["Acompanhe o ícone com um texto que explique o estado."] },
});
