import { EASE, MOTION, canAnimate } from "./tokens";

/**
 * Transform and opacity through the Web Animations API: the browser plays them
 * on the compositor, so a page still rendering never freezes a fade or a
 * slide. The transform is added (`composite: "add"`) to the element's own, so
 * an element that is already translated or scaled keeps it.
 */
export interface Frame {
  opacity?: number;
  x?: number;
  y?: number;
  scale?: number;
  scaleX?: number;
  scaleY?: number;
  rotate?: number;
}

export interface PlayOptions {
  durationMs: number;
  delayMs?: number;
  easing?: string;
  fill?: FillMode;
}

function hasTransform(frame: Frame): boolean {
  return [
    frame.x,
    frame.y,
    frame.scale,
    frame.scaleX,
    frame.scaleY,
    frame.rotate,
  ].some((value) => value !== undefined);
}

function transformOf(frame: Frame): string {
  const scale = frame.scale ?? 1;
  const scaleX = (frame.scaleX ?? 1) * scale;
  const scaleY = (frame.scaleY ?? 1) * scale;
  return `translate3d(${frame.x ?? 0}px, ${frame.y ?? 0}px, 0) scale(${scaleX}, ${scaleY}) rotate(${frame.rotate ?? 0}deg)`;
}

export function playComposite(
  node: Element,
  from: Frame,
  to: Frame,
  { durationMs, delayMs = 0, easing = EASE.soft, fill: fillMode }: PlayOptions,
): Animation[] {
  if (!canAnimate()) return [];
  const timing: KeyframeAnimationOptions = {
    duration: durationMs,
    delay: delayMs,
    easing,
    // Holds the first frame through the delay, so a staggered item never
    // shows at rest before its turn.
    fill: fillMode ?? "backwards",
  };
  const animations: Animation[] = [];
  if (from.opacity !== undefined || to.opacity !== undefined) {
    animations.push(
      node.animate(
        [{ opacity: from.opacity ?? 1 }, { opacity: to.opacity ?? 1 }],
        timing,
      ),
    );
  }
  if (hasTransform(from) || hasTransform(to)) {
    animations.push(
      node.animate(
        [{ transform: transformOf(from) }, { transform: transformOf(to) }],
        {
          ...timing,
          composite: "add",
        },
      ),
    );
  }
  return animations;
}

export interface EnterOptions {
  x?: number;
  y?: number;
  scale?: number;
  durationMs?: number;
  delayMs?: number;
  easing?: string;
}

/** Fades the node in from a small offset. Never hides it first: with motion
 *  off it simply stays where it is. */
export function playEnter(
  node: Element,
  options: EnterOptions = {},
): Animation[] {
  const {
    x,
    y = MOTION.distance,
    scale,
    durationMs = MOTION.enter,
    delayMs = 0,
    easing = EASE.out,
  } = options;
  return playComposite(
    node,
    { opacity: 0, x, y, scale },
    { opacity: 1 },
    {
      durationMs,
      delayMs,
      easing,
    },
  );
}

/** The delay of the `index`-th item of a cascade, capped so a long list still
 *  settles quickly. */
export function staggerDelay(index: number): number {
  return Math.min(index, MOTION.maxStaggered) * MOTION.stagger;
}

/** Plays `playEnter` on each node one after the other. */
export function playCascade(
  nodes: ArrayLike<Element>,
  options: Omit<EnterOptions, "delayMs"> & { delayMs?: number } = {},
): Animation[] {
  const list = Array.from(nodes).slice(0, MOTION.maxStaggered + 2);
  return list.flatMap((node, index) =>
    playEnter(node, {
      ...options,
      delayMs: (options.delayMs ?? 0) + staggerDelay(index),
    }),
  );
}

export function cancelAll(animations: Animation[]) {
  animations.forEach((animation) => animation.cancel());
}
