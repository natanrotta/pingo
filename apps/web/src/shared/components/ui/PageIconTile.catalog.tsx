import { defineCatalogEntry, editable } from "../catalog";
import { PageIconTile } from "./PageIconTile";
import { FiGrid, FiInbox, FiSend } from "../icons";
const symbols = { inbox: FiInbox, grid: FiGrid, send: FiSend };

function Demo({ symbol }: { symbol: keyof typeof symbols }) {
  return <PageIconTile icon={symbols[symbol]} />;
}

const Example = editable(
  Demo,
  { symbol: Object.keys(symbols) },
  { scenario: true },
);

export const pageIconTileCatalog = defineCatalogEntry({
  id: "page-icon-tile",
  name: "Ícone de página",
  group: "motion",
  components: ["PageIconTile"],
  description: "Destaca a seção atual com o símbolo animado do cabeçalho.",
  example: {
    name: "PageIconTile · props",
    render: () => <Example symbol="inbox" />,
  },
  variants: [{ name: "Grade", render: () => <Example symbol="grid" /> }],
  rules: { do: ["Mantenha o título ao lado do símbolo decorativo."] },
});
