import { memo } from "react";
import { Box } from "@chakra-ui/react";
import { CopyButton } from "@/shared/components/ui/CopyButton";

interface CodeSnippetProps {
  /** What is copied. */
  value: string;
  /** What is shown, when it hides part of what is copied (a token). */
  shown?: string;
  copyLabel: string;
  dataCy?: string;
}

/** A block of code to paste, on ink, with its copy button. */
export const CodeSnippet = memo(function CodeSnippet({
  value,
  shown,
  copyLabel,
  dataCy,
}: CodeSnippetProps) {
  return (
    <Box position="relative">
      <Box
        as="pre"
        data-cy={dataCy}
        bg="bg.ink"
        color="text.onInk"
        borderRadius="lg"
        textStyle="mono"
        fontSize="xs"
        lineHeight="1.6"
        p="3"
        pr="10"
        whiteSpace="pre-wrap"
        wordBreak="break-all"
      >
        {shown ?? value}
      </Box>
      <CopyButton
        value={value}
        ariaLabel={copyLabel}
        position="absolute"
        top="1.5"
        right="1.5"
        size="xs"
        color="text.rail"
        _hover={{ color: "text.onInk", bg: "border.rail" }}
      />
    </Box>
  );
});
