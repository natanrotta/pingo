import { defineCatalogEntry, editable } from "../catalog";

import { AssigneeAvatar as BaseAssigneeAvatar } from "./AssigneeAvatar";

const AssigneeAvatar = editable(BaseAssigneeAvatar, {
  name: "text",
  size: { min: 16, max: 96 },
});

export const assigneeAvatarCatalog = defineCatalogEntry({
  id: "assignee-avatar",
  name: "Avatar do responsável",
  group: "media",
  components: ["AssigneeAvatar"],
  description: "Mostra quem atende a conversa ou acompanha o negócio.",
  example: {
    name: "AssigneeAvatar · props",
    render: () => (
      <AssigneeAvatar
        assignee={{ type: "agent", color: 3 }}
        name="Follow-up"
        size={36}
      />
    ),
  },
  variants: [
    {
      name: "Pessoa",
      render: () => (
        <AssigneeAvatar
          assignee={{ type: "user", avatarRef: "user-14" }}
          name="Você"
        />
      ),
    },
    {
      name: "Sem responsável",
      render: () => <AssigneeAvatar assignee={null} name="Ninguém" />,
    },
  ],
  rules: { do: ["Passe null se ainda não houver responsável."] },
});
