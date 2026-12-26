import { useState } from "react";
import { Flex, Stack, Text } from "@chakra-ui/react";
import { EmojiPicker } from "@/shared/components/ui/EmojiPicker";
import { StyleguideLabel } from "@/shared/components/catalog/StyleguideLabel";
import type { CatalogEntry } from "@/shared/components/catalog/entry";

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

export default {
  id: "emoji",
  title: "Emojis",
  group: "conversas",
  components: ["EmojiPicker"],
  description: "Escolha de emoji por teclado ou ponteiro.",
  rule: "Mantenha o foco no campo de composição após inserir o emoji.",
  order: 102,
  Preview: EmojiPickers,
} satisfies CatalogEntry;
