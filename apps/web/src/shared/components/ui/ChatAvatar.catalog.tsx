import { defineCatalogEntry, editable } from "../catalog";

import { ChatAvatar as BaseChatAvatar } from "./ChatAvatar";

const ChatAvatar = editable(BaseChatAvatar, {
  name: "text",
  isGroup: false,
  channel: ["WHATSAPP", "WHATSAPP_OFFICIAL", "INSTAGRAM"],
  size: ["sm", "md", "lg"],
});

export const chatAvatarCatalog = defineCatalogEntry({
  id: "chat-avatar",
  name: "Avatar de conversa",
  group: "media",
  components: ["ChatAvatar"],
  description: "Representa contato ou grupo com o selo do canal.",
  example: {
    name: "ChatAvatar · props",
    render: () => <ChatAvatar name="Ana Souza" channel="WHATSAPP" size="md" />,
  },
  variants: [
    {
      name: "Grupo",
      render: () => (
        <ChatAvatar
          name="Vendas"
          isGroup
          groupSeed="vendas"
          channel="WHATSAPP"
        />
      ),
    },
    {
      name: "Ilustração",
      render: () => (
        <ChatAvatar
          name="Clara"
          avatarRef="avatar-14"
          channel="INSTAGRAM"
          size="lg"
        />
      ),
    },
  ],
  states: [
    {
      name: "Sem nome",
      render: () => <ChatAvatar name={null} channel="WHATSAPP_OFFICIAL" />,
    },
  ],
  rules: { do: ["Use uma chave estável para as cores dos grupos."] },
});
