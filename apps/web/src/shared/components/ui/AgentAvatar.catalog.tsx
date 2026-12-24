import { defineCatalogEntry, editable } from "../catalog";
import { AGENT_COLOR_COUNT } from "@pingo/shared-types";
import { AgentAvatar as BaseAgentAvatar } from "./AgentAvatar";

const AgentAvatar = editable(BaseAgentAvatar, {
  name: "text",
  size: { min: 16, max: 96 },
  color: { min: 0, max: AGENT_COLOR_COUNT - 1 },
});

export const agentAvatarCatalog = defineCatalogEntry({
  id: "agent-avatar",
  name: "Avatar de agente",
  group: "media",
  components: ["AgentAvatar"],
  description: "Distingue um agente de IA de uma pessoa.",
  example: {
    name: "AgentAvatar · props",
    render: () => <AgentAvatar name="SDR Bot" size={36} color={0} />,
  },
  variants: [
    {
      name: "Compacto",
      render: () => <AgentAvatar name="Follow-up" size={22} color={3} />,
    },
  ],
  rules: { do: ["Use o índice de cor registrado para o agente."] },
});
