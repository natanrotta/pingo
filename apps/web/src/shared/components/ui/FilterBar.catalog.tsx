import { defineCatalogEntry, editable } from "../catalog";
import { useState } from "react";
import { FilterBar as BaseFilterBar } from "./FilterBar";

const FilterBar = editable(
  BaseFilterBar,
  {
    searchPlaceholder: "text",
    searchLabel: "text",
    searchValue: "text",
    size: ["sm", "md"],
  },
  { bind: { searchValue: "onSearchChange" } },
);

function Example({
  initial,
  ...props
}: Omit<
  React.ComponentProps<typeof FilterBar>,
  "searchValue" | "onSearchChange"
> & { initial: string }) {
  const [value, setValue] = useState<string>(initial);
  return <FilterBar {...props} searchValue={value} onSearchChange={setValue} />;
}

export const filterBarCatalog = defineCatalogEntry({
  id: "filter-bar",
  name: "Busca",
  group: "forms",
  components: ["FilterBar"],
  description: "Busca por texto na lista atual.",
  preview: "block",
  example: {
    name: "FilterBar · props",
    render: () => (
      <Example
        initial=""
        searchLabel="Buscar dispositivo"
        searchPlaceholder="Nome ou número"
      />
    ),
  },
  variants: [
    {
      name: "Compacta",
      render: () => (
        <Example initial="Vendas" size="sm" searchPlaceholder="Buscar" />
      ),
    },
  ],
  rules: { do: ["Use um nome acessível que indique o objeto da busca."] },
});
