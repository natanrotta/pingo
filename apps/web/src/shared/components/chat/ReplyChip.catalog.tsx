import { defineCatalogEntry, editable } from "../catalog";
import { useState } from "react";
import { Button } from "@chakra-ui/react";
import { ReplyChip as BaseReplyChip } from "./ReplyChip";

const ReplyChip = editable(BaseReplyChip, {
  author: "text",
  text: "text",
  fromMe: false,
});

function Example() {
  const [active, setActive] = useState(true);
  return active ? (
    <ReplyChip
      author="Ana"
      text="Abrem no sábado?"
      fromMe={false}
      onCancel={() => setActive(false)}
    />
  ) : (
    <Button onClick={() => setActive(true)}>Responder</Button>
  );
}

export const replyChipCatalog = defineCatalogEntry({
  id: "reply-chip",
  name: "Resposta em edição",
  group: "chat",
  components: ["ReplyChip"],
  description: "Mostra a mensagem que será citada na resposta.",
  preview: "block",
  example: { name: "ReplyChip · props", render: () => <Example /> },
  variants: [],
  rules: { do: ["Permita cancelar a citação sem perder o texto digitado."] },
});
