import { useState } from "react";
import { Flex, Stack, Text } from "@chakra-ui/react";
import { EmojiPicker } from "@/shared/components/ui/EmojiPicker";
import { StyleguideLabel } from "@/shared/components/catalog/StyleguideLabel";
import {
  editable,
  sample,
  type CatalogEntry,
} from "@/shared/components/catalog/entry";

/** The emoji button of a composer: a grid of common emojis, by keyboard
 *  too; and how it looks disabled. */
function EmojiPickers() {
  const [picked, setPicked] = useState("");
  return (
    <Stack gap={3}>
      <StyleguideLabel>Seletor de emoji</StyleguideLabel>
      <Flex gap={3} align="center">
        <EmojiPicker
          label="Emoji"
          onSelect={(emoji) => setPicked(picked + emoji)}
        />
        <EmojiPicker
          label="Emoji (desativado)"
          onSelect={() => undefined}
          isDisabled
        />
        <Text fontSize="sm" color="text.secondary" minH="5">
          {picked}
        </Text>
      </Flex>
    </Stack>
  );
}

const Picker = editable(EmojiPicker, { label: "text", isDisabled: false });
function EmojiExample({
  disabled = false,
  initial = "",
}: {
  disabled?: boolean;
  initial?: string;
}) {
  const [picked, set] = useState(initial);
  return (
    <Flex gap="2" align="center">
      <Picker
        label="Emoji"
        isDisabled={disabled}
        onSelect={(emoji) => set(picked + emoji)}
      />
      <Text>{picked}</Text>
    </Flex>
  );
}

export default {
  example: sample("EmojiPicker · props", () => <EmojiExample />),
  variants: [sample("Com mensagem", () => <EmojiExample initial="Olá!" />)],
  states: [sample("Desabilitado", () => <EmojiExample disabled />)],
  id: "emoji",
  title: "Emojis",
  group: "conversas",
  components: ["EmojiPicker"],
  description: "Escolha de emoji por teclado ou ponteiro.",
  rule: "Mantenha o foco no campo de composição após inserir o emoji.",
  order: 102,
  Preview: EmojiPickers,
} satisfies CatalogEntry;
