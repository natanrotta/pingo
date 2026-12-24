import { defineCatalogEntry, editable } from "../catalog";
import { useState } from "react";
import { FiFilter } from "../icons";
import { FilterMenu as BaseFilterMenu } from "./FilterMenu";

const FilterMenu = editable(
  BaseFilterMenu,
  {
    label: "text",
    value: ["all", "text", "image"],
    options: { items: { label: "text" } },
  },
  { bind: { value: "onChange" } },
);

function Example({
  initial,
  ...props
}: Omit<React.ComponentProps<typeof FilterMenu>, "value" | "onChange"> & {
  initial: string;
}) {
  const [value, setValue] = useState<string>(initial);
  return <FilterMenu {...props} value={value} onChange={setValue} />;
}

export const filterMenuCatalog = defineCatalogEntry({
  id: "filter-menu",
  name: "Menu de filtro",
  group: "forms",
  components: ["FilterMenu"],
  description: "Mostra a escolha ativa no gatilho do menu.",
  example: {
    name: "FilterMenu · props",
    render: () => (
      <Example
        initial="all"
        label="Tipo"
        allValue="all"
        icon={FiFilter}
        options={[
          { value: "all", label: "Todos" },
          { value: "text", label: "Texto" },
          { value: "image", label: "Imagem" },
        ]}
      />
    ),
  },
  variants: [],
  rules: { do: ["Inclua uma opção para retirar o filtro."] },
});
