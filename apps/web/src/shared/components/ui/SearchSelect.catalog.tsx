import { defineCatalogEntry, editable } from "../catalog";
import { useState } from "react";
import { SearchSelect as BaseSearchSelect } from "./SearchSelect";

const SearchSelect = editable(
  BaseSearchSelect,
  {
    label: "text",
    placeholder: "text",
    search: "text",
    emptyText: "text",
    isLoading: false,
    isDisabled: false,
  },
  { bind: { search: "onSearchChange" } },
);

function Example({ loading = false }: { loading?: boolean }) {
  const [value, setValue] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const items = ["Ana", "Bruno", "Carla"].filter((item) =>
    item.toLowerCase().includes(search.toLowerCase()),
  );
  return (
    <SearchSelect
      label="Contato"
      placeholder="Selecione"
      searchPlaceholder="Buscar contato"
      search={search}
      onSearchChange={setSearch}
      value={value}
      items={items}
      getKey={(item) => item}
      renderItem={(item) => item}
      isSelected={(item) => item === value}
      onSelect={setValue}
      isLoading={loading}
      emptyText="Nenhum contato"
    />
  );
}

export const searchSelectCatalog = defineCatalogEntry({
  id: "search-select",
  name: "Seleção com busca",
  group: "forms",
  components: ["SearchSelect"],
  description: "Filtra uma lista de opções ao digitar.",
  preview: "block",
  example: { name: "SearchSelect · props", render: () => <Example /> },
  variants: [],
  states: [{ name: "Carregando", render: () => <Example loading /> }],
  rules: { do: ["Diferencie a busca sem resultado do carregamento."] },
});
