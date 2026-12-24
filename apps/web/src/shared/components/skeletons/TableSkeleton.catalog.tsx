import { defineCatalogEntry, editable } from "../catalog";

import { TableSkeleton as BaseTableSkeleton } from "./TableSkeleton";

const TableSkeleton = editable(BaseTableSkeleton, {
  rows: { min: 1, max: 12 },
  columns: { min: 1, max: 6 },
  hasAvatar: false,
});

export const tableSkeletonCatalog = defineCatalogEntry({
  id: "table-skeleton",
  name: "Esqueleto de tabela",
  group: "feedback",
  components: ["TableSkeleton"],
  description: "Reserva o espaço de tabela durante o carregamento.",
  preview: "block",
  example: {
    name: "TableSkeleton · props",
    render: () => <TableSkeleton rows={3} columns={3} />,
  },
  variants: [
    {
      name: "Com avatar",
      render: () => <TableSkeleton rows={4} columns={3} hasAvatar />,
    },
  ],
  rules: {
    do: ["Aproxime a disposição do conteúdo final para reduzir deslocamentos."],
  },
});
