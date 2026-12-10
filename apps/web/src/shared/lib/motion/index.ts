/**
 * The motion layer of the app. Three tools, each for its own job:
 * - CSS transitions (theme recipes) for hover, press and state changes;
 * - WAAPI (`composite.ts`, `effects.ts`) for enters, cascades and indicators
 *   that slide, on the compositor;
 * - GSAP (`gsapRuntime.ts`, the only file importing it) for timelines,
 *   pointer-driven values and SVG. Imported from
 *   `@/shared/lib/motion/gsapRuntime`, not from here: it configures GSAP when
 *   it loads, so through this barrel it would ride in every chunk, the entry
 *   one included.
 * Every piece is off under `prefers-reduced-motion` and under tests.
 */
export {
  EASE,
  MOTION,
  canAnimate,
  motionRuntime,
  prefersReducedMotion,
} from "./tokens";
export {
  cancelAll,
  playCascade,
  playComposite,
  playEnter,
  staggerDelay,
  type EnterOptions,
  type Frame,
} from "./composite";
export { useReducedMotion } from "./useReducedMotion";
export {
  originOf,
  playScreenTransition,
  type ScreenTransitionKind,
} from "./screenTransition";
export {
  useCascade,
  useEnterOnChange,
  useEnterOnMount,
  usePopIn,
  useSlidingIndicator,
  type IndicatorAxis,
} from "./effects";
