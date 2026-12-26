import type { ReactNode } from "react";
import { Box, Flex } from "@chakra-ui/react";
import type { CatalogPreview } from "@/shared/components/catalog/entry";

interface PreviewSurfaceProps {
  mode: CatalogPreview;
  grid?: boolean;
  width?: string;
  minH?: string;
  children: ReactNode;
}

export function PreviewSurface({
  mode,
  grid = false,
  width,
  minH = "10rem",
  children,
}: PreviewSurfaceProps) {
  return (
    <Flex
      align="safe center"
      justify="safe center"
      minH={minH}
      overflow="auto"
      position="relative"
      bg={grid ? "bg.subtle" : "bg.surface"}
      backgroundImage={
        grid
          ? "radial-gradient(circle, var(--chakra-colors-border-default) 0.0625rem, transparent 0.0625rem)"
          : undefined
      }
      backgroundSize="1rem 1rem"
      p={{ base: 3, md: 5 }}
      css={{ contain: "layout" }}
    >
      <Box
        flexShrink={0}
        w={width ?? "full"}
        boxSizing={width ? "content-box" : undefined}
        minW={0}
        bg={width ? "bg.surface" : undefined}
        borderWidth={width ? "1px" : undefined}
        borderColor="border.subtle"
        borderRadius="lg"
        px={width ? 3 : 0}
        py={width ? 6 : 0}
      >
        {mode === "block" ? (
          children
        ) : (
          <Flex justify="safe center" align="center" wrap="wrap" gap={3}>
            {children}
          </Flex>
        )}
      </Box>
    </Flex>
  );
}
