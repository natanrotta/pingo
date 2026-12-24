import { defineCatalogEntry, editable } from "../catalog";
import { useState } from "react";
import type { AssigneeDTO } from "@pingo/shared-types";
import { AssigneeMenu as BaseAssigneeMenu } from "./AssigneeMenu";

const AssigneeMenu = editable(BaseAssigneeMenu, {
  variant: ["compact", "field"],
  isBusy: false,
});
const agents = [
  { id: "1", name: "SDR Bot", color: 0 },
  { id: "2", name: "Follow-up", color: 3 },
];

function Example({
  variant,
  busy = false,
}: {
  variant: "compact" | "field";
  busy?: boolean;
}) {
  const [value, setValue] = useState<AssigneeDTO | null>(null);
  return (
    <AssigneeMenu
      agents={agents}
      value={value}
      variant={variant}
      isBusy={busy}
      onChange={(target) => {
        if (!target) return setValue(null);
        if (target.type === "user")
          return setValue({
            type: "user",
            id: "u1",
            name: "Você",
            avatarRef: "user-14",
          });
        const agent = agents.find((item) => item.id === target.agentId);
        if (agent) setValue({ type: "agent", ...agent });
      }}
    />
  );
}

export const assigneeMenuCatalog = defineCatalogEntry({
  id: "assignee-menu",
  name: "Seletor de responsável",
  group: "forms",
  components: ["AssigneeMenu"],
  description: "Transfere a conversa para uma pessoa ou agente.",
  example: {
    name: "AssigneeMenu · props",
    render: () => <Example variant="compact" />,
  },
  variants: [{ name: "Campo", render: () => <Example variant="field" /> }],
  states: [
    { name: "Salvando", render: () => <Example variant="field" busy /> },
  ],
  rules: { do: ["Ofereça apenas agentes ativos para a nova atribuição."] },
});
