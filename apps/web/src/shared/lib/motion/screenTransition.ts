import { motionRuntime, prefersReducedMotion } from "./tokens";

/**
 * Whole-screen transitions for a preference that repaints everything at once.
 * Built on the View Transitions API: the browser snapshots the old screen,
 * runs `update`, and the two snapshots animate on the compositor (no layout
 * per frame). Where the API is missing, motion is reduced or under tests,
 * `update` simply runs.
 *
 * - `ink`      theme — the new screen spreads from the picked control as a
 *              growing circle, like a drop of ink.
 * - `zoom-in` / `zoom-out`  font size — the camera moves with the type: a
 *              bigger size flies the old screen past you (it grows and blurs
 *              away) while the new one arrives from further back; a smaller
 *              size does the reverse.
 * - `sweep`    language — a reading-direction pass rewrites the screen: the
 *              new language is uncovered left to right while the old text
 *              drifts back and fades.
 */
export type ScreenTransitionKind = "ink" | "zoom-in" | "zoom-out" | "sweep";

interface Origin {
  x: number;
  y: number;
}

type ViewTransitionDocument = Document & {
  startViewTransition?: (update: () => Promise<void> | void) => {
    ready: Promise<void>;
    finished: Promise<void>;
  };
};

const EASE_OUT = "cubic-bezier(0.22, 1, 0.36, 1)";
const OLD = "::view-transition-old(root)";
const NEW = "::view-transition-new(root)";

/**
 * Lets what the update scheduled (next-themes' class swap in an effect, the
 * i18n re-render) commit. Message-channel ticks — the same yield React's
 * scheduler uses — never frames (rendering is paused while a view transition
 * captures, so `requestAnimationFrame` never fires) and never `setTimeout`
 * (throttled to ~1s in some tabs, which froze the old snapshot on screen).
 */
const tick = () =>
  new Promise<void>((resolve) => {
    const channel = new MessageChannel();
    channel.port1.onmessage = () => {
      channel.port1.close();
      resolve();
    };
    channel.port2.postMessage(null);
  });

const settle = async () => {
  for (let i = 0; i < 3; i++) await tick();
};

export function originOf(
  element: Element | null | undefined,
): Origin | undefined {
  if (!element) return undefined;
  const rect = element.getBoundingClientRect();
  return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
}

export async function playScreenTransition(
  kind: ScreenTransitionKind,
  update: () => Promise<void> | void,
  origin?: Origin,
): Promise<void> {
  const doc = document as ViewTransitionDocument;
  if (
    !doc.startViewTransition ||
    !motionRuntime.enabled ||
    prefersReducedMotion()
  ) {
    await update();
    return;
  }

  const root = document.documentElement;
  const transition = doc.startViewTransition(async () => {
    await update();
    await settle();
  });

  try {
    await transition.ready;
    const { x, y } = origin ?? { x: innerWidth / 2, y: innerHeight / 2 };
    if (kind === "ink") {
      const radius = Math.hypot(
        Math.max(x, innerWidth - x),
        Math.max(y, innerHeight - y),
      );
      root.animate(
        {
          clipPath: [
            `circle(0px at ${x}px ${y}px)`,
            `circle(${radius}px at ${x}px ${y}px)`,
          ],
        },
        {
          duration: 720,
          easing: "cubic-bezier(0.65, 0, 0.35, 1)",
          pseudoElement: NEW,
        },
      );
      root.animate(
        {
          transform: ["scale(1)", "scale(0.985)"],
          filter: ["brightness(1)", "brightness(0.92)"],
        },
        { duration: 720, easing: EASE_OUT, pseudoElement: OLD },
      );
    } else if (kind === "zoom-in" || kind === "zoom-out") {
      const grow = kind === "zoom-in";
      const transformOrigin = `${x}px ${y}px`;
      root.animate(
        {
          transform: [`scale(${grow ? 0.86 : 1.14})`, "scale(1)"],
          opacity: [0, 1],
          filter: ["blur(4px)", "blur(0px)"],
          transformOrigin: [transformOrigin, transformOrigin],
        },
        { duration: 680, easing: EASE_OUT, pseudoElement: NEW },
      );
      root.animate(
        {
          transform: ["scale(1)", `scale(${grow ? 1.18 : 0.84})`],
          opacity: [1, 0],
          filter: ["blur(0px)", "blur(10px)"],
          transformOrigin: [transformOrigin, transformOrigin],
        },
        {
          duration: 520,
          easing: "cubic-bezier(0.4, 0, 1, 1)",
          pseudoElement: OLD,
        },
      );
    } else {
      root.animate(
        { clipPath: ["inset(0 100% 0 0)", "inset(0 0% 0 0)"] },
        {
          duration: 760,
          easing: "cubic-bezier(0.76, 0, 0.24, 1)",
          pseudoElement: NEW,
        },
      );
      root.animate(
        {
          transform: ["translateX(0)", "translateX(-3%)"],
          opacity: [1, 0.2],
          filter: ["blur(0px)", "blur(3px)"],
        },
        {
          duration: 760,
          easing: "cubic-bezier(0.76, 0, 0.24, 1)",
          pseudoElement: OLD,
        },
      );
    }
    await transition.finished;
  } catch {
    // A skipped transition (another one started) has already applied the update.
  }
}
