export { EASE, MOTION } from "@pingo/theme/motion";
/** Off under tests (jsdom has no compositor and specs want the final state). */
export const motionRuntime = {
  enabled: import.meta.env.MODE !== "test",
};

export function prefersReducedMotion(): boolean {
  if (!motionRuntime.enabled) return true;
  if (
    typeof window === "undefined" ||
    typeof window.matchMedia !== "function"
  ) {
    return false;
  }
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/** True when an animation may run: motion on, not reduced, WAAPI available. */
export function canAnimate(): boolean {
  return (
    motionRuntime.enabled &&
    !prefersReducedMotion() &&
    typeof Element !== "undefined" &&
    typeof Element.prototype.animate === "function"
  );
}
