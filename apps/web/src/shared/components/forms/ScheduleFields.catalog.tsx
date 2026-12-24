import { defineCatalogEntry, editable } from "../catalog";
import { useState } from "react";
import {
  defaultSchedule,
  type ScheduleInput,
} from "@/shared/utils/scheduleInput";
import { ScheduleFields as BaseScheduleFields } from "./ScheduleFields";

const ScheduleFields = editable(BaseScheduleFields, { error: "text" });

function Example({
  initial,
  ...props
}: Omit<React.ComponentProps<typeof ScheduleFields>, "value" | "onChange"> & {
  initial: ScheduleInput;
}) {
  const [value, setValue] = useState<ScheduleInput>(initial);
  return <ScheduleFields {...props} value={value} onChange={setValue} />;
}

export const scheduleFieldsCatalog = defineCatalogEntry({
  id: "schedule-fields",
  name: "Agendamento",
  group: "forms",
  components: ["ScheduleFields"],
  description: "Data e hora de envio no fuso de São Paulo.",
  preview: "block",
  example: {
    name: "ScheduleFields · props",
    render: () => (
      <Example initial={defaultSchedule()} dataCy="schedule-example" />
    ),
  },
  variants: [],
  states: [
    {
      name: "No passado",
      render: () => (
        <Example
          initial={{ date: "2020-02-01", time: "09:00" }}
          dataCy="past-example"
          error="Escolha um horário futuro."
        />
      ),
    },
  ],
  rules: { do: ["Mostre o erro do agendamento junto aos dois campos."] },
});
