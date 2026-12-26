import { CountBadge } from "../ui/CountBadge";

interface NavCountProps {
  count: number;
}

/** The count on a navigation item over the backdrop: what waits for the user
 *  there. Decorative: the item's name says it (`nav.withPending`). */
export function NavCount({ count }: NavCountProps) {
  return <CountBadge variant="navigation" count={count} />;
}
