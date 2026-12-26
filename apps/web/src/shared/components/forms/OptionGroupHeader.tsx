import type { PropsWithChildren } from "react";
import { Flex, Text } from "@chakra-ui/react";

/** Stays above its options until the next group takes its place. */
export function OptionGroupHeader({
  label,
  children,
}: PropsWithChildren<{ label: string }>) {
  return (
    <Flex
      position="sticky"
      top="0"
      zIndex={2}
      bg="bg.panel"
      align="center"
      gap="2"
      py="1.5"
      borderBottomWidth="1px"
      borderColor="border.default"
    >
      <Text textStyle="label">{label}</Text>
      {children}
    </Flex>
  );
}
