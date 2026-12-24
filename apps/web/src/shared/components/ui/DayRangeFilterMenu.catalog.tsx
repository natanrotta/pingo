import { defineCatalogEntry, editable } from "../catalog";
import { useState } from "react";
import { DayRangeFilterMenu as BaseDayRangeFilterMenu } from "./DayRangeFilterMenu";

const DayRangeFilterMenu = editable(BaseDayRangeFilterMenu, { label: "text" });

function Example() {
  const [range, setRange] = useState<{
    from: string | null;
    to: string | null;
  }>({ from: null, to: null });
  return (
    <DayRangeFilterMenu
      label="Período"
      {...range}
      onChange={(from, to) => setRange({ from: from || null, to: to || null })}
      onClear={() => setRange({ from: null, to: null })}
    />
  );
}

export const dayRangeFilterMenuCatalog = defineCatalogEntry({
  id: "day-range-filter-menu",
  name: "Filtro de período",
  group: "forms",
  components: ["DayRangeFilterMenu"],
  description: "Seleciona um intervalo de dias para filtrar registros.",
  example: { name: "DayRangeFilterMenu · props", render: () => <Example /> },
  variants: [],
  rules: {
    do: ["Mantenha as duas datas juntas e considere os dias das extremidades."],
  },
});
