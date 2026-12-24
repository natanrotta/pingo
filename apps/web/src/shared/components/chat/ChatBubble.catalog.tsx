import { Box } from "@chakra-ui/react";
import { defineCatalogEntry, editable } from "../catalog";
import { ChatBubble as BaseBubble } from "./ChatBubble";
import { BUBBLE_SAMPLES } from "./bubbleSamples.catalog";

const ChatBubble = editable(BaseBubble, {
  compact: false,
  isFirst: false,
  showAuthor: false,
  channel: ["WHATSAPP", "WHATSAPP_OFFICIAL", "INSTAGRAM"],
  errorText: "text",
});
const samples = BUBBLE_SAMPLES.map(({ id, caption, canRetry, ...sample }) => ({
  id,
  name: caption,
  render: () => (
    <Box bg="chat.bg" p={4} borderRadius="lg">
      <ChatBubble
        {...sample}
        onRetry={canRetry ? () => undefined : undefined}
      />
    </Box>
  ),
}));

export const chatBubbleCatalog = defineCatalogEntry({
  id: "chat-bubble",
  name: "Balão de mensagem",
  group: "chat",
  components: ["ChatBubble"],
  description:
    "Mensagens recebidas e enviadas, anexos, respostas e eventos de Instagram.",
  preview: "block",
  example: samples[0],
  variants: samples.slice(1),
  rules: {
    do: [
      "Passe o canal da conversa para interpretar o conteúdo da mensagem.",
      "Ative a opção de nova tentativa somente quando o envio puder ser repetido.",
    ],
  },
});
