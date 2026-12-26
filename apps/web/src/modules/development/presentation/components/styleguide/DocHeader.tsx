import { Box, Flex, Heading, Text } from "@chakra-ui/react";
import type { ReactNode } from "react";

export function DocHeader({
  title,
  description,
  meta,
}: {
  title: string;
  description: string;
  meta?: ReactNode;
}) {
  return (
    <Box mb={5}>
      <Flex align="center" flexWrap="wrap" gap={3}>
        <Heading
          as="h1"
          fontSize={{ base: "3xl", md: "4xl" }}
          letterSpacing="tight"
          lineHeight="short"
          fontWeight="semibold"
        >
          {title}
        </Heading>
        {meta}
      </Flex>
      <Text mt={2} fontSize="md" color="text.secondary" maxW="48rem">
        {description}
      </Text>
    </Box>
  );
}
