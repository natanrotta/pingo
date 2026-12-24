import { defineCatalogEntry, editable } from "../catalog";

import { AgentBanner as BaseAgentBanner } from "./AgentBanner";

const AgentBanner = editable(BaseAgentBanner, {
  title: "text",
  description: "text",
  actionLabel: "text",
  variant: ["bar", "card"],
  isBusy: false,
});

export const agentBannerCatalog = defineCatalogEntry({
  id: "agent-banner",
  name: "Aviso de agente",
  group: "feedback",
  components: ["AgentBanner"],
  description: "Indica quando um agente cuida do atendimento.",
  preview: "block",
  example: {
    name: "AgentBanner · props",
    render: () => (
      <AgentBanner
        agent={{ name: "SDR Bot", color: 0 }}
        title="SDR Bot cuida deste negócio"
        actionLabel="Assumir agora"
        variant="card"
        onAction={() => undefined}
      />
    ),
  },
  variants: [
    {
      name: "Barra",
      render: () => (
        <AgentBanner
          agent={{ name: "Follow-up", color: 3 }}
          title="Follow-up atende esta conversa"
          actionLabel="Assumir"
          variant="bar"
          onAction={() => undefined}
        />
      ),
    },
  ],
  rules: { do: ["Dê uma ação direta para a pessoa assumir a conversa."] },
});
