import { useEffect, useLayoutEffect, useRef, type RefObject } from "react";
import {
  cancelAll,
  playCascade,
  playComposite,
  playEnter,
  type EnterOptions,
} from "./composite";
import { EASE, MOTION, canAnimate } from "./tokens";

export type IndicatorAxis = "x" | "y";

/** The box of `active` relative to `root`'s padding box. */
function boxIn(root: HTMLElement, active: HTMLElement) {
  // A dialog can still be scaling in. Its visual rect is smaller than the
  // layout box, but the indicator is sized in the track's local coordinates.
  if (active.offsetParent === root) {
    return {
      left: active.offsetLeft,
      top: active.offsetTop,
      width: active.offsetWidth,
      height: active.offsetHeight,
    };
  }
  const rootRect = root.getBoundingClientRect();
  const rect = active.getBoundingClientRect();
  return {
    left: rect.left - rootRect.left - root.clientLeft + root.scrollLeft,
    top: rect.top - rootRect.top - root.clientTop + root.scrollTop,
    width: rect.width,
    height: rect.height,
  };
}

/**
 * One indicator (a tab's underline, a segmented thumb, the rail's tab) that
 * travels to the active item instead of each item drawing its own. `root` is
 * the positioned container; `indicator` is absolutely placed at its top-left
 * and gets its size and offset here. Along `axis` it follows the item's
 * position and length; across it the caller's CSS decides.
 *
 * On a change it jumps to the new place in the layout, then plays from the old
 * place back to rest on the compositor (FLIP), stretching while it travels.
 * The first placement, a resize and reduced motion just place it.
 */
export function useSlidingIndicator(
  rootRef: RefObject<HTMLElement | null>,
  indicatorRef: RefObject<HTMLElement | null>,
  activeSelector: string,
  activeKey: unknown,
  axis: IndicatorAxis = "x",
) {
  const placed = useRef(false);

  useLayoutEffect(() => {
    const root = rootRef.current;
    const indicator = indicatorRef.current;
    if (!root || !indicator) return;

    const place = (animate: boolean) => {
      const active = root.querySelector<HTMLElement>(activeSelector);
      if (!active) {
        indicator.style.opacity = "0";
        return;
      }
      const from = indicator.getBoundingClientRect();
      const wasVisible = indicator.style.opacity !== "0";
      indicator.getAnimations?.().forEach((animation) => animation.cancel());
      const box = boxIn(root, active);
      indicator.style.opacity = "1";
      indicator.style.transformOrigin = "0 0";
      if (axis === "x") {
        indicator.style.width = `${box.width}px`;
        indicator.style.transform = `translate3d(${box.left}px, 0, 0)`;
      } else {
        indicator.style.height = `${box.height}px`;
        indicator.style.transform = `translate3d(0, ${box.top}px, 0)`;
      }
      if (!animate || !wasVisible || !canAnimate()) return;
      const to = indicator.getBoundingClientRect();
      const delta = axis === "x" ? from.left - to.left : from.top - to.top;
      const stretch =
        axis === "x"
          ? from.width / (to.width || 1)
          : from.height / (to.height || 1);
      if (Math.abs(delta) < 0.5 && Math.abs(stretch - 1) < 0.01) return;
      const start =
        axis === "x"
          ? `translate3d(${delta}px, 0, 0) scaleX(${stretch})`
          : `translate3d(0, ${delta}px, 0) scaleY(${stretch})`;
      indicator.animate(
        [{ transform: start }, { transform: "translate3d(0, 0, 0) scale(1)" }],
        {
          duration: MOTION.slide,
          easing: EASE.slide,
          composite: "add",
        },
      );
    };

    place(placed.current);
    placed.current = true;

    if (typeof ResizeObserver === "undefined") return;
    // An observer reports once as soon as it observes: that first report is
    // not a resize, and re-placing then would cut the slide just started.
    let observed = false;
    const observer = new ResizeObserver(() => {
      if (observed) place(false);
      observed = true;
    });
    observer.observe(root);
    // The active item too: its width moves when its weight or a count changes
    // (or the font arrives) while the strip keeps its size.
    const active = root.querySelector<HTMLElement>(activeSelector);
    if (active) observer.observe(active);
    return () => observer.disconnect();
  }, [rootRef, indicatorRef, activeSelector, activeKey, axis]);
}

/** Plays an enter on the node when it mounts. */
export function useEnterOnMount(
  nodeRef: RefObject<Element | null>,
  options: EnterOptions = {},
) {
  useLayoutEffect(() => {
    const node = nodeRef.current;
    if (!node) return;
    const animations = playEnter(node, options);
    return () => cancelAll(animations);
    // Only on mount: the options are a literal at every call site.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nodeRef]);
}

/** Plays an enter on the node each time `key` changes (not on mount): the
 *  panel under a tab bar, a step of a wizard. */
export function useEnterOnChange(
  nodeRef: RefObject<Element | null>,
  key: unknown,
  options: EnterOptions = { y: 6, durationMs: MOTION.base },
) {
  const first = useRef(true);
  useLayoutEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    const node = nodeRef.current;
    if (!node) return;
    const animations = playEnter(node, options);
    return () => cancelAll(animations);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
}

/** A cascade over the items `pick` returns, on mount and on each `key` change. */
export function useCascade(
  rootRef: RefObject<HTMLElement | null>,
  key: unknown,
  pick: (root: HTMLElement) => ArrayLike<Element>,
  options: Omit<EnterOptions, "delayMs"> & { delayMs?: number } = {},
) {
  useLayoutEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const animations = playCascade(pick(root), options);
    return () => cancelAll(animations);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
}

/** A small pop (scale with overshoot) when `active` turns true: a badge that
 *  appears, a check that lands. */
export function usePopIn(nodeRef: RefObject<Element | null>, active: boolean) {
  const was = useRef(active);
  useEffect(() => {
    const node = nodeRef.current;
    const became = active && !was.current;
    was.current = active;
    if (!node || !became) return;
    const animations = playComposite(
      node,
      { scale: 0.6, opacity: 0 },
      { scale: 1, opacity: 1 },
      {
        durationMs: MOTION.enter,
        easing: EASE.bounce,
      },
    );
    return () => cancelAll(animations);
  }, [nodeRef, active]);
}
