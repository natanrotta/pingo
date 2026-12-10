import { useLayoutEffect, type DependencyList, type RefObject } from "react";
import { gsap } from "gsap";

/**
 * The one file that imports GSAP. Everything else takes `gsap` from
 * `@/shared/lib/motion`, so every tween in the app runs under the same
 * settings (an ESLint rule refuses `import "gsap"` anywhere else).
 *
 * What GSAP is for here:
 *   - choreography that needs a timeline or a physics ease (the kanban moves);
 *   - pointer-driven, continuous values (`quickTo`), SVG attributes.
 * What it is not for:
 *   - enters, cascades and sliding indicators: WAAPI (`composite.ts`), which
 *     runs on the compositor, so a route still rendering never stutters them;
 *   - hover, press and state changes: CSS transitions in the theme recipes;
 *   - endless loops: CSS keyframes on transform/opacity. Never `repeat: -1`.
 */
gsap.config({ force3D: true, nullTargetWarn: false, autoSleep: 60 });

// A new tween on a property takes it over from the running one instead of
// fighting it frame by frame (the jitter of fast hovers).
gsap.defaults({ overwrite: "auto" });

// After a long frame (a tab switch, a heavy render) resume smoothly instead of
// jumping every tween ahead by the time that was lost.
gsap.ticker.lagSmoothing(500, 33);

export { gsap };

/**
 * GSAP inside a component: every tween and `set` made in `setup` belongs to a
 * `gsap.context` scoped to `scope`, reverted on unmount or when `deps` change —
 * tweens killed and every inline style GSAP wrote removed, so no node keeps a
 * stale `transform` or `opacity`. `setup` may return a cleanup of its own.
 */
export function useGsapScope(
  scope: RefObject<Element | null>,
  setup: (scope: Element) => void | (() => void),
  deps: DependencyList,
) {
  useLayoutEffect(() => {
    const element = scope.current;
    if (!element) return;
    let cleanup: void | (() => void);
    const ctx = gsap.context(() => {
      cleanup = setup(element);
    }, element);
    return () => {
      cleanup?.();
      ctx.revert();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
}
