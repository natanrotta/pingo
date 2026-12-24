import { defineCatalogEntry, editable } from "../catalog";
import { useState } from "react";
import { ActionMenu as BaseActionMenu } from "./ActionMenu";

const ActionMenu = editable(BaseActionMenu, {
  triggerLabel: "text",
  items: { items: { label: "text", isDanger: false, isDisabled: false } },
});

function Example() {
  const [action, setAction] = useState("");
  return (
    <>
      <ActionMenu
        triggerLabel="Ações de Vendas"
        items={[
          { label: "Editar", onClick: () => setAction("Editar") },
          {
            label: "Excluir",
            isDanger: true,
            onClick: () => setAction("Excluir"),
          },
        ]}
      />
      <output>{action}</output>
    </>
  );
}

export const actionMenuCatalog = defineCatalogEntry({
  id: "action-menu",
  name: "Menu de ações",
  group: "actions",
  components: ["ActionMenu"],
  description: "Reúne ações secundárias de uma linha.",
  example: { name: "ActionMenu · props", render: () => <Example /> },
  variants: [],
  rules: { do: ["Separe as ações destrutivas com isDanger."] },
});
