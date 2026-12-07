import type { PropsWithChildren } from "react";
import { Flex, useMediaQuery } from "@chakra-ui/react";
import { WIDE_SHELL_QUERY } from "@/shared/constants/layout";

/**
 * The bottom corner of every screen where the background work shows (the
 * imports of history, of contacts): its widgets pile up instead of covering
 * each other. With none shown it takes no room.
 */
export function CornerStack({ children }: PropsWithChildren) {
  const [isWide] = useMediaQuery([WIDE_SHELL_QUERY], { ssr: false });
  return (
    <Flex
      direction="column"
      align="flex-end"
      gap={3}
      position="fixed"
      zIndex="sticky"
      right={isWide ? 6 : 3}
      // Over the bottom navigation of a narrow screen.
      bottom={isWide ? 6 : "calc(env(safe-area-inset-bottom) + 76px)"}
      data-cy="corner-stack"
    >
      {children}
    </Flex>
  );
}
