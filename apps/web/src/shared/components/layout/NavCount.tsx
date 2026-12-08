import { chakra } from "@chakra-ui/react";

interface NavCountProps {
  count: number;
}

/** The count on a navigation item over the backdrop: what waits for the user
 *  there. Decorative: the item's name says it (`nav.withPending`). */
export function NavCount({ count }: NavCountProps) {
  return (
    <chakra.span
      aria-hidden
      data-cy="nav-count"
      position="absolute"
      top="2px"
      right="2px"
      display="inline-flex"
      alignItems="center"
      justifyContent="center"
      minW="16px"
      h="16px"
      px="4px"
      borderRadius="full"
      bg="status.warning.onInk"
      color="bg.backdrop"
      fontSize="2xs"
      fontWeight="600"
      lineHeight="1"
      textStyle="numeric"
      boxShadow="0 0 0 2px {colors.bg.backdrop}"
    >
      {count > 99 ? "99+" : count}
    </chakra.span>
  );
}
