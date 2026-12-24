import { defineCatalogEntry, editable } from "../catalog";
import { useState } from "react";
import { Box } from "@chakra-ui/react";
import { MessageActionBar as BaseMessageActionBar } from "./MessageActionBar";

const MessageActionBar = editable(BaseMessageActionBar, { fromMe: false });

function Example({ fromMe = false }: { fromMe?: boolean }) {
  const [action, setAction] = useState("");
  const [reaction, setReaction] = useState<string | null>(null);
  return (
    <Box css={{ "& [data-cy=message-actions]": { opacity: 1 } }}>
      <MessageActionBar
        fromMe={fromMe}
        reactions={["👍", "❤️", "😂"]}
        myReaction={reaction}
        onReact={(emoji) => setReaction(reaction === emoji ? null : emoji)}
        onReply={() => setAction("Resposta")}
        onCopy={() => setAction("Cópia")}
      />
      <output>
        {action} {reaction}
      </output>
    </Box>
  );
}

export const messageActionBarCatalog = defineCatalogEntry({
  id: "message-action-bar",
  name: "Ações da mensagem",
  group: "chat",
  components: ["MessageActionBar"],
  description: "Oferece resposta, cópia e reações junto ao balão.",
  example: { name: "MessageActionBar · props", render: () => <Example /> },
  variants: [{ name: "Enviada", render: () => <Example fromMe /> }],
  rules: { do: ["Mostre somente as ações disponíveis para a mensagem."] },
});
