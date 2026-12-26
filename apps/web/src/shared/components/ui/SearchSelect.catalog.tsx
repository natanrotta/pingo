import { useState } from "react";
import { Flex, Stack } from "@chakra-ui/react";
import type { CatalogEntry } from "../catalog/entry";
import { SwitchRow } from "../forms/SwitchRow";
import { RoundCheck } from "./RoundCheck";
import { SearchSelect } from "./SearchSelect";

function Choices() {
  const [value, setValue] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [locked, setLocked] = useState(false);
  return (
    <Stack gap="4">
      <SwitchRow
        variant="card"
        size="sm"
        label="Desabilitar seleção"
        checked={locked}
        onChange={setLocked}
      />
      <SearchSelect
        label="Cidade"
        placeholder="Escolha uma cidade"
        searchPlaceholder="Buscar cidade"
        value={value}
        search={search}
        onSearchChange={setSearch}
        isDisabled={locked}
        items={["Curitiba", "Porto Alegre", "Recife"].filter((city) =>
          city.toLowerCase().includes(search.toLowerCase()),
        )}
        getKey={(city) => city}
        renderItem={(city) => (
          <Flex gap="2">
            <RoundCheck checked={city === value} />
            {city}
          </Flex>
        )}
        isSelected={(city) => city === value}
        onSelect={setValue}
        emptyText="Nenhuma cidade encontrada"
      />
    </Stack>
  );
}

export default {
  id: "choices",
  title: "Seleção com busca",
  group: "formularios",
  order: 160,
  components: ["SearchSelect", "RoundCheck", "SwitchRow"],
  description: "Escolha em uma lista pesquisável e marcador de seleção.",
  rule: "A opção controla o foco e anuncia a seleção. RoundCheck é apenas o indicador visual.",
  Preview: Choices,
} satisfies CatalogEntry;
