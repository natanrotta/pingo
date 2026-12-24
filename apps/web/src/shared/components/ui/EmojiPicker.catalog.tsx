import { defineCatalogEntry, editable } from "../catalog";
import { useState } from "react";
import { EmojiPicker as BaseEmojiPicker } from "./EmojiPicker";

const EmojiPicker = editable(BaseEmojiPicker, {
  label: "text",
  isDisabled: false,
});

function Example() {
  const [message, setMessage] = useState("");
  return (
    <>
      <EmojiPicker
        label="Emoji"
        onSelect={(emoji) => setMessage(message + emoji)}
      />
      <output>{message}</output>
    </>
  );
}

export const emojiPickerCatalog = defineCatalogEntry({
  id: "emoji-picker",
  name: "Seletor de emoji",
  group: "overlays",
  components: ["EmojiPicker"],
  description: "Adiciona emojis a uma mensagem.",
  example: { name: "EmojiPicker · props", render: () => <Example /> },
  variants: [],
  states: [
    {
      name: "Desativado",
      render: () => (
        <EmojiPicker label="Emoji" isDisabled onSelect={() => undefined} />
      ),
    },
  ],
  rules: { do: ["Mantenha o foco no compositor após a escolha."] },
});
