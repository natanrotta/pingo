import { useLayoutEffect, useRef } from "react";
import { Flex } from "@chakra-ui/react";
import { useLocation, useOutlet } from "react-router-dom";
import { MOTION, cancelAll, playEnter } from "@/shared/lib/motion";

/**
 * The page under the shell, keyed by pathname: a new page replaces the old one
 * at once and rises 6px into place (220ms, on the compositor), while its header
 * plays its own entrance (`PageHeader`). `pageOf` names one page for the
 * pathnames that swap in place, without an entrance.
 *
 * The shell's scroll root outlives the routes, so it goes back to the top with
 * each new page. The box is a flex column that grows, so a page can fill the
 * height left in the panel.
 */
export function PageTransition({
  pageOf = (pathname) => pathname,
}: {
  pageOf?: (pathname: string) => string;
}) {
  const { pathname } = useLocation();
  const page = pageOf(pathname);
  const outlet = useOutlet();
  const rootRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const scrollRoot = root.closest("[data-app-scroll]");
    if (scrollRoot) scrollRoot.scrollTop = 0;
    const animations = playEnter(root, { y: 6, durationMs: MOTION.base });
    return () => cancelAll(animations);
  }, [page]);

  return (
    <Flex
      key={page}
      ref={rootRef}
      direction="column"
      flex="1 0 auto"
      data-cy="page-transition"
    >
      {outlet}
    </Flex>
  );
}
