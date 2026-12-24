import { memo } from "react";
import { useSwatchValue } from "../../hooks/useSwatchValue";
import { Box, Flex, Icon, Text, chakra } from "@chakra-ui/react";

import { useGuideCopy } from "../../hooks/useGuideCopy";

export const TokenSwatch = memo(function TokenSwatch({
  token,
  compact = false,
}: {
  token: string;
  compact?: boolean;
}) {
  const { copy, icon, label } = useGuideCopy(token);
  const { swatch, value } = useSwatchValue(token, compact);
  const title = label + " · " + token;
  if (compact)
    return (
      <chakra.button
        type="button"
        flex={1}
        minH={16}
        title={title}
        aria-label={title}
        bg={token}
        onClick={copy}
        _hover={{
          boxShadow: "inset 0 0 0 0.125rem var(--chakra-colors-border-strong)",
        }}
        _focusVisible={{ outlineOffset: "-0.1875rem" }}
      />
    );
  return (
    <chakra.button
      type="button"
      onClick={copy}
      title={title}
      aria-label={title}
      textAlign="start"
      borderWidth="1px"
      borderColor="border.default"
      borderRadius="xl"
      overflow="hidden"
      _hover={{ borderColor: "border.strong", boxShadow: "sm" }}
    >
      <Box
        ref={swatch}
        h={20}
        bg={token}
        borderBottomWidth="1px"
        borderColor="border.default"
      />
      <Flex p={3} justify="space-between" align="center" gap={1}>
        <Box minW={0} fontFamily="mono" fontSize="xs">
          <Text overflowWrap="anywhere" fontWeight="medium">
            {token}
          </Text>
          <Text mt={1} color="text.muted">
            {value}
          </Text>
        </Box>
        <Icon as={icon} color="text.muted" boxSize={3.5} />
      </Flex>
    </chakra.button>
  );
});
