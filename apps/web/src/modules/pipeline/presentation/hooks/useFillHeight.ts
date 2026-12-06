import { useLayoutEffect, useRef, useState } from "react";

/** The least height, so a short window still shows a few cards. */
const MIN_HEIGHT = 360;

/**
 * The height from the element's top down to the foot of the panel it sits
 * in (`main`), less `gap`: the board fills the screen and its columns scroll
 * inside, never the page. Measured again when the window or the content
 * above it (a toolbar that wraps) changes.
 */
export function useFillHeight<T extends HTMLElement>(gap: number) {
  const ref = useRef<T>(null);
  const [height, setHeight] = useState<number | null>(null);

  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return undefined;
    const measure = () => {
      const panel = element.closest("main");
      const bottom = panel ? panel.getBoundingClientRect().bottom : window.innerHeight;
      const next = Math.max(MIN_HEIGHT, Math.floor(bottom - element.getBoundingClientRect().top - gap));
      setHeight((current) => (current === next ? current : next));
    };
    measure();
    window.addEventListener("resize", measure);
    const observer = new ResizeObserver(measure);
    if (element.parentElement) observer.observe(element.parentElement);
    const panel = element.closest("main");
    if (panel) observer.observe(panel);
    return () => {
      window.removeEventListener("resize", measure);
      observer.disconnect();
    };
  }, [gap]);

  return { ref, height };
}
