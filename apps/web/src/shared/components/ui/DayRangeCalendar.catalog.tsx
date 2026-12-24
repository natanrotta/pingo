import { defineCatalogEntry, editable } from "../catalog";
import { useState } from "react";
import { DayRangeCalendar as BaseDayRangeCalendar } from "./DayRangeCalendar";

const DayRangeCalendar = editable(BaseDayRangeCalendar, { ariaLabel: "text" });

function Example() {
  const [range, setRange] = useState<{
    from: string | null;
    to: string | null;
  }>({ from: null, to: null });
  return (
    <DayRangeCalendar
      ariaLabel="Período"
      {...range}
      onChange={(from, to) => setRange({ from: from || null, to: to || null })}
    />
  );
}

export const dayRangeCalendarCatalog = defineCatalogEntry({
  id: "day-range-calendar",
  name: "Calendário de período",
  group: "forms",
  components: ["DayRangeCalendar"],
  description: "Seleciona um intervalo de dias para filtrar registros.",
  example: { name: "DayRangeCalendar · props", render: () => <Example /> },
  variants: [],
  rules: {
    do: ["Mantenha as duas datas juntas e considere os dias das extremidades."],
  },
});
