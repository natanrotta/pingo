import { defineCatalogEntry, editable } from "../catalog";
import { useState } from "react";
import { ReactionPicker as BaseReactionPicker } from "./ReactionPicker";

const ReactionPicker = editable(
  BaseReactionPicker,
  { selected: ["👍", "❤️", "😂", "😮", "😢", "🙏"], label: "text" },
  { bind: { selected: "onPick" } },
);

function Example() {
  const [selected, setSelected] = useState<string | null>("👍");
  return (
    <ReactionPicker
      label="Reações"
      options={["👍", "❤️", "😂", "😮", "😢", "🙏"]}
      selected={selected}
      onPick={(emoji) => setSelected(emoji === selected ? null : emoji)}
    />
  );
}

export const reactionPickerCatalog = defineCatalogEntry({
  id: "reaction-picker",
  name: "Reações",
  group: "chat",
  components: ["ReactionPicker"],
  description: "Escolhe ou remove uma reação de uma mensagem.",
  example: { name: "ReactionPicker · props", render: () => <Example /> },
  variants: [],
  rules: { do: ["Mantenha a ordem das reações ao trocar a seleção."] },
});
