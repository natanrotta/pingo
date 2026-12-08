import { Box, chakra, Flex, Text } from "@chakra-ui/react";
import type { AiActionBlock } from "@/modules/ai-actions/domain/entities/AiAction";

interface AiActionBodyProps {
  blocks: AiActionBlock[];
}

/**
 * The free part of an action: the blocks the agent wrote, drawn from a closed
 * vocabulary. Never markup: a block is text, pairs, a message or a list.
 */
export function AiActionBody({ blocks }: AiActionBodyProps) {
  return (
    <Flex direction="column" gap="3" data-cy="ai-action-body">
      {blocks.map((block, index) => (
        // Blocks have no id and never reorder.
        <Block key={index} block={block} />
      ))}
    </Flex>
  );
}

function Block({ block }: { block: AiActionBlock }) {
  if (block.type === "fields") {
    return (
      <Box
        as="dl"
        data-block="fields"
        borderWidth="1px"
        borderColor="border.subtle"
        borderRadius="lg"
        overflow="hidden"
      >
        {block.items.map((item, index) => (
          <Flex
            key={`${item.label}-${index}`}
            gap="4"
            px="3"
            py="2"
            fontSize="sm"
            borderBottomWidth="1px"
            borderColor="border.subtle"
            _last={{ borderBottomWidth: 0 }}
          >
            <Text as="dt" w="38%" flexShrink={0} color="text.muted">
              {item.label}
            </Text>
            <Text as="dd" flex="1" minW={0} wordBreak="break-word">
              {item.value}
            </Text>
          </Flex>
        ))}
      </Box>
    );
  }
  if (block.type === "message") {
    return (
      <Box
        data-block="message"
        alignSelf="flex-start"
        maxW="85%"
        px="3"
        py="2"
        borderRadius="14px"
        bg="chat.in"
        color="chat.text"
        fontSize="sm"
        whiteSpace="pre-wrap"
        wordBreak="break-word"
      >
        {block.text}
      </Box>
    );
  }
  if (block.type === "list") {
    return (
      <chakra.ul
        data-block="list"
        ps="5"
        fontSize="sm"
        listStyleType="disc"
        display="flex"
        flexDirection="column"
        gap="1"
      >
        {block.items.map((item, index) => (
          <li key={`${item}-${index}`}>{item}</li>
        ))}
      </chakra.ul>
    );
  }
  // A text block, and any block of a newer server that still carries a text.
  const text = (block as { text?: unknown }).text;
  if (typeof text !== "string") return null;
  return (
    <Text data-block="text" fontSize="sm" whiteSpace="pre-wrap" lineHeight="1.55">
      {text}
    </Text>
  );
}
