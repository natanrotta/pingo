import {EASE,MOTION} from "./motion"
import {
  defineAnimationStyles,
  defineKeyframes,
  defineTokens,
} from "@chakra-ui/react";

/**
 * How things move, after the prototype. One vocabulary, so a menu, a dialog, a
 * drawer and a tab all feel made by the same hand:
 *
 * - **Pop** (menu, select, combobox, popover, hover card): grows from 96% at
 *   the trigger (`--transform-origin`, set by the positioner) while fading in
 *   — 180ms — and shrinks away faster than it came (120ms).
 * - **Dialog**: rises 10px while scaling from 97%, 260ms on the standard
 *   curve; leaves in 160ms.
 * - **Drawer**: slides in from its edge in 320ms (`.rdrawer`).
 * - **Tab**: the underline of the active tab grows from 30% (`tabIn`, 280ms).
 * - **Notice at the bottom**: rises 10px (350ms).
 * - **Live**: a dot breathes a ring (`winPing`), only for a live state.
 *
 * Only `opacity` and `transform` animate, so it runs on the compositor.
 * `prefers-reduced-motion` collapses every one of them (`motionGlobalCss`).
 *
 * A loop (`pingo-ping`, `pingo-typing`) has no end to rest on, so its user
 * states its still look under `_motionReduce` with `animation: "none"`: the
 * live dot keeps a soft steady ring (`StatusBadge`), a typing dot sits at full
 * opacity (its own opacity is 1; the keyframe dims it only while it runs).
 */
export const durations=defineTokens.durations({
 fast:{value:MOTION.fast+"ms"},base:{value:MOTION.base+"ms"},enter:{value:MOTION.enter+"ms"},slide:{value:MOTION.slide+"ms"}
})
export const easings = defineTokens.easings({
 soft:{value:EASE.soft},
  /** Quick, decelerating, no bounce: hovers, tabs, drawers (`.2,.8,.2,1`). */
  standard: { value: "cubic-bezier(0.2, 0.8, 0.2, 1)" },
  /** What leaves: accelerates out of view. */
  exit: { value: "cubic-bezier(0.4, 0, 1, 1)" },
  /** A small overshoot: a reaction, a switch's knob (`.3,1.4,.5,1`). */
  spring: { value: EASE.spring },
  /** The rail highlight's travel (`.34,1.25,.5,1`). */
  glide: { value: "cubic-bezier(0.34, 1.25, 0.5, 1)" },
  /** What arrives: fast start, long settle (`--e-out`). */
  out: { value: EASE.out },
  /** A press or a pop with a clear bounce (`--e-spring`). */
  bounce: { value: EASE.bounce },
  /** An indicator travelling to its new place. */
  slide: { value: EASE.slide },
});

export const keyframes = defineKeyframes({
  "pingo-pop-in": {
    from: { opacity: 0, transform: "scale(0.96)" },
    to: { opacity: 1, transform: "scale(1)" },
  },
  "pingo-pop-out": {
    from: { opacity: 1, transform: "scale(1)" },
    to: { opacity: 0, transform: "scale(0.97)" },
  },
  "pingo-dialog-in": {
    from: { opacity: 0, transform: "translateY(10px) scale(0.97)" },
    to: { opacity: 1, transform: "translateY(0) scale(1)" },
  },
  "pingo-dialog-out": {
    from: { opacity: 1, transform: "translateY(0) scale(1)" },
    to: { opacity: 0, transform: "translateY(6px) scale(0.98)" },
  },
  "pingo-drawer-in": {
    from: { transform: "translateX(100%)" },
    to: { transform: "translateX(0)" },
  },
  "pingo-drawer-out": {
    from: { transform: "translateX(0)" },
    to: { transform: "translateX(100%)" },
  },
  "pingo-fade-in": {
    from: { opacity: 0 },
    to: { opacity: 1 },
  },
  "pingo-fade-out": {
    from: { opacity: 1 },
    to: { opacity: 0 },
  },
  "pingo-tab-in": {
    from: { opacity: 0, transform: "scaleX(0.3)" },
    to: { opacity: 1, transform: "scaleX(1)" },
  },
  "pingo-rise-in": {
    from: { opacity: 0, transform: "translateY(10px)" },
    to: { opacity: 1, transform: "translateY(0)" },
  },
  "pingo-reaction-pop": {
    from: { transform: "scale(0.3)" },
    to: { transform: "scale(1)" },
  },
  "pingo-ping": {
    "0%": { transform: "scale(1)", opacity: 0.55 },
    "80%, 100%": { transform: "scale(2.8)", opacity: 0 },
  },
  // The dot of a nav item breathes while something waits there (`nbPulse`).
  "pingo-nav-pulse": {
    "0%, 100%": { transform: "scale(1)" },
    "50%": { transform: "scale(0.78)" },
  },
  // The glyph of a page tile floats a hair (`hxFloat`).
  "pingo-tile-float": {
    "0%, 100%": { transform: "translateY(0)" },
    "50%": { transform: "translateY(-2px)" },
  },
  // A streak of light crosses a page tile now and then (`hxShine`).
  "pingo-tile-shine": {
    "0%, 60%": { transform: "translateX(-140%) skewX(-18deg)" },
    "85%, 100%": { transform: "translateX(320%) skewX(-18deg)" },
  },
  // A tooltip beside the rail slides in from the item (`tipIn`).
  "pingo-tip-in": {
    from: { opacity: 0, transform: "translateX(-4px)" },
    to: { opacity: 1, transform: "translateX(0)" },
  },
  // The empty state (`.es`): its parts rise in one after the other, the halo
  // breathes, a ring spins, another pulses out, the tile floats and a streak
  // of light crosses it.
  "pingo-es-in": {
    from: { opacity: 0, transform: "translateY(8px)" },
    to: { opacity: 1, transform: "translateY(0)" },
  },
  "pingo-spin": {
    to: { transform: "rotate(360deg)" },
  },
  "pingo-es-pulse": {
    "0%": { transform: "scale(0.7)", opacity: 0.9 },
    "100%": { transform: "scale(1.08)", opacity: 0 },
  },
  "pingo-es-float": {
    "0%, 100%": { transform: "translateY(0)" },
    "50%": { transform: "translateY(-5px)" },
  },
  "pingo-es-breath": {
    "0%, 100%": { opacity: 0.55, transform: "scale(0.9)" },
    "50%": { opacity: 1, transform: "scale(1.05)" },
  },
  "pingo-es-shine": {
    "0%, 55%": { transform: "translateX(-120%)" },
    "85%, 100%": { transform: "translateX(120%)" },
  },
  // A checkbox that gets checked swells a little (`chkPop`) while its tick
  // draws itself (`chkDraw`).
  "pingo-check-pop": {
    "45%": { transform: "scale(1.16)" },
  },
  "pingo-check-draw": {
    from: { strokeDashoffset: 26 },
  },
  "pingo-typing": {
    "0%, 80%, 100%": { opacity: 0.3 },
    "40%": { opacity: 1 },
  },
});

const EASE_STANDARD = "cubic-bezier(0.2, 0.8, 0.2, 1)";
const EASE_EXIT = "cubic-bezier(0.4, 0, 1, 1)";

export const animationStyles = defineAnimationStyles({
  "pingo-pop-in": {
    value: {
      animationName: "pingo-pop-in",
      animationDuration: "180ms",
      animationTimingFunction: EASE_STANDARD,
    },
  },
  "pingo-pop-out": {
    value: {
      animationName: "pingo-pop-out",
      animationDuration: "120ms",
      animationTimingFunction: EASE_EXIT,
    },
  },
  "pingo-tab-in": {
    value: {
      animationName: "pingo-tab-in",
      animationDuration: "280ms",
      animationTimingFunction: EASE_STANDARD,
    },
  },
  "pingo-rise-in": {
    value: {
      animationName: "pingo-rise-in",
      animationDuration: "350ms",
      animationTimingFunction: EASE_STANDARD,
    },
  },
});

/** Slot styles for a floating layer's content (`_open` / `_closed`). */
export const popMotion = {
  _open: { animationStyle: "pingo-pop-in", animationDuration: "180ms" },
  _closed: { animationStyle: "pingo-pop-out", animationDuration: "120ms" },
} as const;

/** Slot styles for a dialog's content, applied through its motion preset. */
export const dialogMotion = {
  _open: {
    animationName: "pingo-dialog-in",
    animationDuration: "260ms",
    animationTimingFunction: EASE_STANDARD,
  },
  _closed: {
    animationName: "pingo-dialog-out",
    animationDuration: "160ms",
    animationTimingFunction: EASE_EXIT,
  },
} as const;

/** Slot styles for a drawer that enters from the end edge. */
export const drawerMotion = {
  _open: {
    animationName: "pingo-drawer-in",
    animationDuration: "320ms",
    animationTimingFunction: EASE_STANDARD,
  },
  _closed: {
    animationName: "pingo-drawer-out",
    animationDuration: "200ms",
    animationTimingFunction: EASE_EXIT,
  },
} as const;

/** Slot styles for a scrim. */
export const scrimMotion = {
  _open: {
    animationName: "pingo-fade-in",
    animationDuration: "200ms",
    animationTimingFunction: "ease",
  },
  _closed: {
    animationName: "pingo-fade-out",
    animationDuration: "160ms",
    animationTimingFunction: "ease",
  },
} as const;
