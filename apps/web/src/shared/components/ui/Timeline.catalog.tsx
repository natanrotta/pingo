import { defineCatalogEntry, editable } from "../catalog";

import { Timeline as BaseTimeline } from "./Timeline";

const Timeline = editable(BaseTimeline, {
  items: { items: { content: "text", meta: "text" } },
  markerSize: { min: 12, max: 48 },
});

export const timelineCatalog = defineCatalogEntry({
  id: "timeline",
  name: "Linha do tempo",
  group: "data",
  components: ["Timeline"],
  description: "Agrupa eventos por dia na ordem fornecida.",
  preview: "block",
  example: {
    name: "Timeline · props",
    render: () => (
      <Timeline
        items={[
          {
            id: "1",
            at: "2026-06-05T15:30:00Z",
            content: "Moveu para Proposta",
            meta: "Ana",
          },
          {
            id: "2",
            at: "2026-06-04T16:00:00Z",
            content: "Criou o negócio",
            meta: "SDR Bot",
          },
        ]}
      />
    ),
  },
  variants: [],
  rules: { do: ["Ordene os eventos antes de montar a lista."] },
});
