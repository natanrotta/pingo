import { useState } from "react";
import { Box, Flex, Stack } from "@chakra-ui/react";
import { DeviceTypeIcon } from "@/shared/components/ui/DeviceTypeIcon";
import { DayRangeCalendar } from "@/shared/components/ui/DayRangeCalendar";
import { DayRangeFilterMenu } from "@/shared/components/ui/DayRangeFilterMenu";
import { FilterBar } from "@/shared/components/ui/FilterBar";
import { FilterMenu } from "@/shared/components/ui/FilterMenu";
import { FiCircleDot, FiMessageCircle } from "@/shared/components/icons";
import { StyleguideLabel } from "@/shared/components/catalog/StyleguideLabel";
import {
  editable,
  sample,
  type CatalogEntry,
} from "@/shared/components/catalog/entry";

/** The filters of a page header (`.srch` + `.fbtn`): a short search and a
 *  menu per facet, which names the choice in force. */
function HeaderFilters() {
  const [search, setSearch] = useState("");
  const [channel, setChannel] = useState("all");
  const [status, setStatus] = useState("off");
  const [days, setDays] = useState<{ from: string | null; to: string | null }>({
    from: null,
    to: null,
  });
  return (
    <Stack gap={3}>
      <StyleguideLabel>Filtros do cabeçalho</StyleguideLabel>
      <Flex gap={2} wrap="wrap" align="center">
        <Flex w="240px">
          <FilterBar
            size="sm"
            searchValue={search}
            onSearchChange={setSearch}
            searchPlaceholder="Buscar nome ou número"
            searchLabel="Buscar dispositivo"
          />
        </Flex>
        <FilterMenu
          label="Canal"
          icon={FiMessageCircle}
          value={channel}
          allValue="all"
          onChange={setChannel}
          options={[
            { value: "all", label: "Todos" },
            {
              value: "WHATSAPP",
              label: "WhatsApp",
              icon: <DeviceTypeIcon type="WHATSAPP" />,
            },
            {
              value: "INSTAGRAM",
              label: "Instagram",
              icon: <DeviceTypeIcon type="INSTAGRAM" />,
            },
          ]}
        />
        <FilterMenu
          label="Status"
          icon={FiCircleDot}
          value={status}
          allValue="all"
          onChange={setStatus}
          options={[
            { value: "all", label: "Todos" },
            { value: "on", tone: "success", label: "Conectados" },
            { value: "off", tone: "error", label: "Desconectados" },
          ]}
        />
        <DayRangeFilterMenu
          label="Enviado em"
          from={days.from}
          to={days.to}
          onChange={(from, to) =>
            setDays({ from: from || null, to: to || null })
          }
          onClear={() => setDays({ from: null, to: null })}
          dataCy="styleguide-day-range"
        />
      </Flex>
      <StyleguideLabel>Período (dentro de um menu de filtro)</StyleguideLabel>
      <Box
        w="280px"
        borderWidth="1px"
        borderColor="border.subtle"
        borderRadius="lg"
        pt="2"
      >
        <DayRangeCalendar
          from={days.from}
          to={days.to}
          onChange={(from, to) =>
            setDays({ from: from || null, to: to || null })
          }
          ariaLabel="Período"
        />
      </Box>
    </Stack>
  );
}

const Search = editable(
  FilterBar,
  { searchPlaceholder: "text", searchValue: "text", size: ["sm", "md"] },
  { bind: { searchValue: "onSearchChange" } },
);
function SearchExample({ compact = false }: { compact?: boolean }) {
  const [query, setQuery] = useState("");
  return (
    <Search
      size={compact ? "sm" : "md"}
      searchValue={query}
      onSearchChange={setQuery}
      searchPlaceholder="Buscar contatos"
    />
  );
}
const Status = editable(FilterMenu<string>, {
  label: "text",
  options: { items: { label: "text" } },
});
function FilterExample() {
  const [value, setValue] = useState("all");
  return (
    <Status
      label="Status"
      icon={FiCircleDot}
      value={value}
      allValue="all"
      onChange={setValue}
      options={[
        { value: "all", label: "Todos" },
        { value: "on", tone: "success", label: "Conectados" },
        { value: "off", tone: "error", label: "Desconectados" },
      ]}
    />
  );
}

export default {
  preview: "block",
  example: sample("FilterBar · props", () => <SearchExample />),
  variants: [
    sample("Compacto", () => <SearchExample compact />),
    sample("Filtro por status", () => <FilterExample />),
  ],
  id: "filters",
  title: "Busca e filtros",
  group: "navegacao",
  components: [
    "FilterBar",
    "FilterMenu",
    "StatusDot",
    "DayRangeCalendar",
    "DayRangeFilterMenu",
  ],
  description:
    "Busca pelo nome e filtros por canal, estado ou intervalo de dias.",
  rule: "Use a versão compacta no cabeçalho. Dê um nome acessível à busca. Use tone para exibir o indicador de status e deixe a opção Todos sem indicador.",
  order: 105,
  Preview: HeaderFilters,
} satisfies CatalogEntry;
