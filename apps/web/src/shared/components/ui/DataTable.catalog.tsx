import { defineCatalogEntry, editable } from "../catalog";
import { useState } from "react";
import { Box } from "@chakra-ui/react";
import { DataTable as BaseDataTable } from "./DataTable";

const DataTable = editable(BaseDataTable, {
  ariaLabel: "text",
  columns: { items: { header: "text" } },
  virtualize: false,
});

function Example({ count = 3 }: { count?: number }) {
  const [selected, setSelected] = useState<string | null>(null);
  const rows = Array.from({ length: count }, (_, i) => ({
    id: String(i),
    name: "Dispositivo " + (i + 1),
    sent: (i + 1) * 12,
  }));
  return (
    <Box maxH="18rem" overflow="auto" bg="bg.surface">
      <DataTable
        rows={rows}
        ariaLabel="Dispositivos"
        columns={[
          { key: "name", header: "Nome", render: (row) => row.name },
          {
            key: "sent",
            header: "Enviadas",
            align: "end",
            render: (row) => row.sent,
          },
        ]}
        getRowId={(row) => row.id}
        selectedId={selected}
        onRowClick={(row) => setSelected(row.id)}
        empty="Nenhum dispositivo"
        virtualize={count > 100}
      />
    </Box>
  );
}

export const dataTableCatalog = defineCatalogEntry({
  id: "data-table",
  name: "Tabela de dados",
  group: "data",
  components: ["DataTable"],
  description: "Organiza registros em colunas e permite selecionar linhas.",
  preview: "block",
  example: { name: "DataTable · props", render: () => <Example /> },
  variants: [{ name: "Lista longa", render: () => <Example count={150} /> }],
  states: [{ name: "Sem registros", render: () => <Example count={0} /> }],
  rules: {
    do: [
      "Use identificadores estáveis e alinhe os valores numéricos à direita.",
    ],
  },
});
