import { defineCatalogEntry, editable } from "../catalog";

import { ChatListSkeleton as BaseChatListSkeleton } from "./ChatListSkeleton";

const ChatListSkeleton = editable(BaseChatListSkeleton, {
  rows: { min: 1, max: 12 },
});

export const chatListSkeletonCatalog = defineCatalogEntry({
  id: "chat-list-skeleton",
  name: "Esqueleto de conversas",
  group: "feedback",
  components: ["ChatListSkeleton"],
  description: "Reserva o espaço de conversas durante o carregamento.",
  preview: "block",
  example: {
    name: "ChatListSkeleton · props",
    render: () => <ChatListSkeleton rows={3} />,
  },
  variants: [],
  rules: {
    do: ["Aproxime a disposição do conteúdo final para reduzir deslocamentos."],
  },
});
