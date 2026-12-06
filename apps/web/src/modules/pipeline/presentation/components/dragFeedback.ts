import { createContext, useContext } from "react";

/** Where a dragged card goes: its stage and its place among the other cards
 *  there (the dragged one left out). */
export interface DropSlot {
  stageId: string;
  index: number;
}

/** A card just dropped: where it lands and the box the dragged copy was in,
 *  so it glides from there to its new place. */
export interface Landing extends DropSlot {
  id: string;
  from: { left: number; top: number };
}

export interface DragFeedback {
  /** The card being dragged, folded away in its column. */
  draggingId: string | null;
  landing: Landing | null;
  /** The card is in its new place: the copy over the board goes. */
  onLanded: (id: string) => void;
}

export const DragFeedbackContext = createContext<DragFeedback>({
  draggingId: null,
  landing: null,
  onLanded: () => undefined,
});

export const useDragFeedback = () => useContext(DragFeedbackContext);

/** Where the line goes: before the card at the slot, or after the last one. */
export function dropEdgeOf(
  ids: readonly string[],
  draggingId: string | null,
  slot: number | null,
): { id: string; edge: "before" | "after" } | null {
  if (slot === null) return null;
  const rest = ids.filter((id) => id !== draggingId);
  const at = rest[slot];
  if (at) return { id: at, edge: "before" };
  const last = rest[rest.length - 1];
  return last ? { id: last, edge: "after" } : null;
}
