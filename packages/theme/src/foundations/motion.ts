/**
 * The motion vocabulary of the app. Durations in milliseconds; the curves are
 * the prototype's (`--e-out`, `--e-spring`, `--e-soft`) plus the slide of a
 * moving indicator. The same names exist as theme tokens (`easings`,
 * `durations`) for CSS.
 */
export const EASE = {
  standard: "cubic-bezier(0.2, 0.8, 0.2, 1)",
  exit: "cubic-bezier(0.4, 0, 1, 1)",
  glide: "cubic-bezier(0.34, 1.25, 0.5, 1)",
  spring: "cubic-bezier(0.3, 1.4, 0.5, 1)",
  /** Things that arrive: fast start, long settle. */
  out: "cubic-bezier(0.16, 1, 0.3, 1)",
  /** A small overshoot: presses, pops, a thumb landing. */
  bounce: "cubic-bezier(0.34, 1.56, 0.64, 1)",
  /** Gentle: fades, panels. */
  soft: "cubic-bezier(0.22, 1, 0.36, 1)",
  /** An indicator travelling to its new place. */
  slide: "cubic-bezier(0.32, 0.72, 0, 1)",
} as const;

export const MOTION = {
  fast: 140,
  base: 220,
  enter: 320,
  slide: 380,
  /** Delay between two items of a cascade. */
  stagger: 35,
  /** Only the first items cascade: the rest are off-screen and would only delay the settle. */
  maxStaggered: 10,
  /** How far an entering element travels, in px. */
  distance: 8,
} as const;
