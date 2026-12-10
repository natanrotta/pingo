/**
 * The motion layer of the app. Three tools, each for its own job:
 * - CSS transitions (theme recipes) for hover, press and state changes;
 * - WAAPI (`composite.ts`, `effects.ts`) for enters, cascades and indicators
 *   that slide, on the compositor;
 * - GSAP (`gsapRuntime.ts`, the only file importing it) for timelines,
 *   pointer-driven values and SVG.
 * Every piece is off under `prefers-reduced-motion` and under tests.
 */
export { gsap, useGsapScope } from "./gsapRuntime";
export { EASE, MOTION, canAnimate, motionRuntime, prefersReducedMotion } from "./tokens";
export {
  cancelAll,
  playCascade,
  playComposite,
  playEnter,
  staggerDelay,
  type EnterOptions,
  type Frame,
} from "./composite";
export {
  useCascade,
  useEnterOnChange,
  useEnterOnMount,
  usePopIn,
  useSlidingIndicator,
  type IndicatorAxis,
} from "./effects";
