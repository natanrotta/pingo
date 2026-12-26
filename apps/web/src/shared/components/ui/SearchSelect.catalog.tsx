import { useState } from "react";
import { Flex, Stack } from "@chakra-ui/react";
import {
  editable,
  sample,
  type CatalogEntry,
} from "@/shared/components/catalog/entry";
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
      <City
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

const Toggle = editable(
  SwitchRow,
  {
    label: "text",
    hint: "text",
    size: ["sm", "md"],
    variant: ["plain", "card"],
    checked: false,
    isDisabled: false,
  },
  { bind: { checked: "onChange" } },
);
function ToggleExample({ disabled = false }: { disabled?: boolean }) {
  const [checked, set] = useState(false);
  return (
    <Toggle
      checked={checked}
      onChange={set}
      label="Notificações"
      hint="Receber avisos de novas conversas"
      variant="card"
      size="sm"
      isDisabled={disabled}
    />
  );
}
const City = editable(SearchSelect<string>, {
  label: "text",
  placeholder: "text",
  searchPlaceholder: "text",
  isDisabled: false,
});

export default {
  preview: "block",
  example: sample("SearchSelect · props", () => <Choices />),
  variants: [sample("Interruptor", () => <ToggleExample />)],
  states: [sample("Desabilitado", () => <ToggleExample disabled />)],
  id: "choices",
  title: "Seleção com busca",
  group: "formularios",
  order: 160,
  components: ["SearchSelect", "RoundCheck", "SwitchRow"],
  description: "Escolha em uma lista pesquisável e marcador de seleção.",
  rule: "A opção controla o foco e anuncia a seleção. RoundCheck é apenas o indicador visual.",
  Preview: Choices,
} satisfies CatalogEntry;
