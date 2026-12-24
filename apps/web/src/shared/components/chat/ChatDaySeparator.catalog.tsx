import { defineCatalogEntry, editable } from "../catalog";

import { ChatDaySeparator as BaseChatDaySeparator } from "./ChatDaySeparator";

const ChatDaySeparator = editable(BaseChatDaySeparator, { label: "text" });

export const chatDaySeparatorCatalog = defineCatalogEntry({
  id: "chat-day-separator",
  name: "Separador de dia",
  group: "chat",
  components: ["ChatDaySeparator"],
  description: "Marca o início de um dia no histórico.",
  preview: "block",
  example: {
    name: "ChatDaySeparator · props",
    render: () => <ChatDaySeparator label="Hoje" />,
  },
  variants: [
    { name: "Dia anterior", render: () => <ChatDaySeparator label="Ontem" /> },
  ],
  rules: { do: ["Use uma data já formatada no idioma da conversa."] },
});
