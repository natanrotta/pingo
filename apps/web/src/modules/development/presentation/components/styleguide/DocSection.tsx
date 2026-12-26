import type { ReactNode } from "react";
import { Box, Heading, Text } from "@chakra-ui/react";

interface DocSectionProps {
  id: string;
  title: string;
  description?: string;
  children: ReactNode;
}

export function DocSection({
  id,
  title,
  description,
  children,
}: DocSectionProps) {
  return (
    <Box as="section" id={id} scrollMarginTop={20} pt={5}>
      <Heading as="h2" textStyle="title" color="text.primary">
        {title}
      </Heading>
      {description && (
        <Text mt={1} fontSize="md" color="text.muted">
          {description}
        </Text>
      )}
      <Box mt={4}>{children}</Box>
    </Box>
  );
}
