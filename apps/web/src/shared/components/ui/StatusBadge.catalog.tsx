import { defineCatalogEntry, editable } from "../catalog";

import { StatusBadge as BaseStatusBadge } from "./StatusBadge";

const StatusBadge = editable(BaseStatusBadge, {
  label: "text",
  status: ["success", "info", "warning", "error", "scheduled", "neutral"],
  isLive: false,
  isPending: false,
  hideDot: false,
});

export const statusBadgeCatalog = defineCatalogEntry({
  id: "status-badge",
  name: "Indicador de status",
  group: "feedback",
  components: ["StatusBadge"],
  description: "Identifica o estado de um dispositivo, mensagem ou campanha.",
  example: {
    name: "StatusBadge · props",
    render: () => <StatusBadge label="Conectado" status="success" isLive />,
  },
  variants: [
    {
      name: "Sem ponto",
      render: () => <StatusBadge status="neutral" label="Rascunho" hideDot />,
    },
    {
      name: "Agendada",
      render: () => <StatusBadge status="scheduled" label="Agendada" />,
    },
  ],
  states: [
    {
      name: "Enviando",
      render: () => <StatusBadge status="info" label="Enviando" isPending />,
    },
    {
      name: "Pausada",
      render: () => <StatusBadge status="warning" label="Pausada" />,
    },
    {
      name: "Falha",
      render: () => <StatusBadge status="error" label="Falhou" />,
    },
  ],
  rules: {
    do: [
      "Combine uma palavra curta com o tom do estado. Reserve isLive para conexões ativas.",
    ],
    dont: ["Evite depender apenas da cor para comunicar o estado."],
  },
});
