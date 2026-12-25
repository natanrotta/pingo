import { useLayoutEffect, useRef } from "react";
import { Flex } from "@chakra-ui/react";
import { matchPath, useLocation, useOutlet } from "react-router-dom";
import { ROUTE_PATHS } from "@/app/router/RoutePaths";
import { MOTION, cancelAll, playEnter } from "@/shared/lib/motion";

/**
 * The page under the shell, keyed by pathname: a new page replaces the old one
 * at once and rises 6px into place (220ms, on the compositor), while its header
 * plays its own entrance (`PageHeader`). Settings keeps its shell when the template editor
 * replaces a new draft URL with the saved template URL.
 *
 * The shell's scroll root outlives the routes, so it goes back to the top with
 * each new page. The box is a flex column that grows, so a page can fill the
 * height left in the panel.
 */
export function PageTransition() {
  const { pathname } = useLocation();
  const page = matchPath(ROUTE_PATHS.customFieldTemplate, pathname)
    ? ROUTE_PATHS.settings
    : pathname;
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
