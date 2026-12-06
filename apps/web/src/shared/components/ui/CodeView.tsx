import { memo, useMemo } from "react";
import { Box, chakra, Flex } from "@chakra-ui/react";

interface CodeViewProps {
  value: string;
  onChange: (value: string) => void;
  /** The accessible name of the editor ("HTML"). */
  ariaLabel: string;
  /** Says the content is wrong: the edge turns red. */
  isInvalid?: boolean;
  /** The id of the line that says why (`aria-describedby`). */
  describedBy?: string;
  dataCy?: string;
  minH?: string;
}

const LINE = "20px";

/**
 * Code to type or paste, with the number of each line in a gutter. The
 * textarea grows with its lines and the frame scrolls both together, so the
 * numbers never drift from their lines. Lines do not wrap.
 */
export const CodeView = memo(function CodeView({
  value,
  onChange,
  ariaLabel,
  isInvalid = false,
  describedBy,
  dataCy = "code-view",
  minH = "320px",
}: CodeViewProps) {
  const lines = useMemo(() => value.split("\n").length, [value]);
  const numbers = useMemo(
    () => Array.from({ length: lines }, (_, index) => index + 1).join("\n"),
    [lines],
  );

  return (
    <Box
      h="full"
      minH={minH}
      overflow="auto"
      bg="bg.sunken"
      borderWidth="1px"
      borderColor={isInvalid ? "status.error.border" : "border.subtle"}
      borderRadius="lg"
      textStyle="mono"
      fontSize="xs"
      lineHeight={LINE}
      _focusWithin={{ borderColor: isInvalid ? "status.error.border" : "border.focus" }}
    >
      <Flex minH="full" w="max-content" minW="full">
        <Box
          as="pre"
          aria-hidden
          flexShrink={0}
          px="3"
          py="3"
          m="0"
          textAlign="right"
          color="text.muted"
          borderRightWidth="1px"
          borderColor="border.subtle"
          userSelect="none"
          textStyle="mono"
          data-cy={`${dataCy}-gutter`}
        >
          {numbers}
        </Box>
        <chakra.textarea
          value={value}
          onChange={(event) => onChange(event.target.value)}
          aria-label={ariaLabel}
          aria-invalid={isInvalid || undefined}
          aria-describedby={describedBy}
          spellCheck={false}
          wrap="off"
          rows={lines + 1}
          flex="1"
          minW="0"
          px="3"
          py="3"
          bg="transparent"
          color="text.primary"
          border="0"
          outline="none"
          resize="none"
          overflow="hidden"
          whiteSpace="pre"
          textStyle="mono"
          fontSize="inherit"
          lineHeight="inherit"
          data-cy={dataCy}
        />
      </Flex>
    </Box>
  );
});
