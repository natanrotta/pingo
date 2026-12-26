import type { PropsWithChildren } from "react";
import { Box } from "@chakra-ui/react";

/** Reserve space immediately, but skip the flash of a fast load. */
export function DelayedSkeleton({ children }: PropsWithChildren) {
  return (
    <Box
      aria-busy="true"
      animationName="fade-in"
      animationDuration="moderate"
      animationDelay="300ms"
      animationFillMode="backwards"
    >
      {children}
    </Box>
  );
}
