import type { KeyboardEvent } from "react";

const OPTION = '[role="option"],input[type="checkbox"]';

/**
 * The arrows of a searchable list inside a popover: from the search, Down goes
 * to the first option; between options, Up and Down step (Up from the first
 * goes back to the search), Home and End jump to the ends. Put it on the
 * element that holds both the search and the list.
 */
export function moveOptionFocus(event: KeyboardEvent<HTMLElement>): void {
  if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) return;
  const options = Array.from(
    event.currentTarget.querySelectorAll<HTMLElement>(OPTION),
  );
  if (options.length === 0) return;
  const active = document.activeElement as HTMLElement | null;
  const index = active ? options.indexOf(active) : -1;
  if (index < 0) {
    // In the search: only Down leaves it; Home and End stay the caret's.
    if (event.key !== "ArrowDown") return;
    event.preventDefault();
    options[0]?.focus();
    return;
  }
  event.preventDefault();
  const last = options.length - 1;
  if (event.key === "ArrowUp" && index === 0) {
    event.currentTarget.querySelector<HTMLElement>("input")?.focus();
    return;
  }
  const target =
    event.key === "Home"
      ? 0
      : event.key === "End"
        ? last
        : event.key === "ArrowDown"
          ? Math.min(index + 1, last)
          : index - 1;
  options[target]?.focus();
}
