import { Box } from "@chakra-ui/react";

/** The dot on a navigation item over the backdrop. Decorative: the item's
 *  name says it (`nav.withUnread`). */
export function UnreadDot() {
  return (
    <Box
      aria-hidden
      data-cy="nav-unread-dot"
      position="absolute"
      top="7px"
      right="7px"
      boxSize="8px"
      borderRadius="full"
      bg="bg.nav-dot"
      boxShadow="shadow.navDot"
      animation="pingo-nav-pulse 2.6s ease-in-out infinite"
      _motionReduce={{ animation: "none" }}
    />
  );
}
