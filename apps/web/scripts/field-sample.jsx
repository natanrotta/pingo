// Isolated layout check using real native date/time inputs and the dashboard theme.
import { createRoot } from "react-dom/client";
import { ChakraProvider, Stack } from "@chakra-ui/react";
import { system } from "@/app/theme";
import { FormField } from "@/shared/components/forms/FormField";
import { ScheduleFields } from "@/shared/components/forms/ScheduleFields";
import { SegmentedControl } from "@/shared/components/ui/SegmentedControl";
import { EmailTemplateSelect } from "@/modules/email-marketing/presentation/components/EmailTemplateSelect";
const noop = () => {};
const template = {
  id: "one",
  name: "Promoção",
  subject: "Só esta semana: 30% de desconto para você",
};
createRoot(document.getElementById("root")).render(
  <ChakraProvider value={system}>
    <Stack maxW="860px">
      <FormField label="Nome" value="Campanha" onChange={noop} data-cy="name" />
      <EmailTemplateSelect
        label="Template"
        value="one"
        templates={[template]}
        onChange={noop}
      />
      <SegmentedControl
        ariaLabel="Envio"
        value="now"
        options={[
          { value: "now", label: "Agora" },
          { value: "later", label: "Agendar" },
        ]}
        onChange={noop}
      />
      <ScheduleFields
        dataCy="send"
        value={{ date: "2026-12-18", time: "22:00" }}
        onChange={noop}
      />
    </Stack>
  </ChakraProvider>,
);
function measure() {
  const rect = (key) =>
    document.querySelector('[data-cy="' + key + '"]')?.getBoundingClientRect();
  const fields = [
    "name",
    "email-template-select",
    "segmented-control",
    "send-date",
    "send-time",
  ].map(rect);
  if (fields.some((r) => !r)) return requestAnimationFrame(measure);
  const heights = fields.map((r) => r.height);
  const [, , , date, time] = fields;
  const aligned =
    date.top === time.top &&
    Math.abs(date.width - time.width) < 1 &&
    date.right < time.left &&
    time.right <= innerWidth;
  const ok =
    aligned && heights.every((h) => h === (innerWidth >= 768 ? 32 : 40));
  fetch("/measurement", {
    method: "POST",
    body: JSON.stringify({ width: innerWidth, heights, aligned, ok }),
  });
}
requestAnimationFrame(measure);
