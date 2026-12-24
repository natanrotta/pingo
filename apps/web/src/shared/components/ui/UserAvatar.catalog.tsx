import { defineCatalogEntry, editable } from "../catalog";

import { UserAvatar as BaseUserAvatar } from "./UserAvatar";

const UserAvatar = editable(BaseUserAvatar, {
  name: "text",
  size: { min: 16, max: 96 },
  avatarRef: "text",
});

export const userAvatarCatalog = defineCatalogEntry({
  id: "user-avatar",
  name: "Avatar de usuário",
  group: "media",
  components: ["UserAvatar"],
  description: "Mostra a ilustração de perfil ou o símbolo padrão.",
  example: {
    name: "UserAvatar · props",
    render: () => <UserAvatar name="Ana" size={36} avatarRef="user-14" />,
  },
  variants: [
    { name: "Sem imagem", render: () => <UserAvatar name="Ana" size={24} /> },
  ],
  rules: {
    do: ["Passe o nome quando a imagem identificar sozinha o usuário."],
  },
});
