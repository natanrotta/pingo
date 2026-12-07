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
  /** Its height: the shadow where it would land is as tall. */
  dragHeight: number;
  /** A drag just ended: the click the pointer makes then opens nothing. */
  wasJustDragged: () => boolean;
  landing: Landing | null;
  /** The card is in its new place: the copy over the board goes. */
  onLanded: (id: string) => void;
}

export const DragFeedbackContext = createContext<DragFeedback>({
  draggingId: null,
  dragHeight: 0,
  wasJustDragged: () => false,
  landing: null,
  onLanded: () => undefined,
});

export const useDragFeedback = () => useContext(DragFeedbackContext);

/** Where a card dragged with its middle at `middleY` goes among a column's
 *  cards (the dragged one left out): after every card whose middle is above
 *  it. Read from the cards as drawn, so the shadow opening under the pointer
 *  never moves the answer (it pushes the cards below it, and their middles,
 *  down with it). */
export function slotIndexAt(middles: readonly number[], middleY: number): number {
  let index = 0;
  while (index < middles.length && middles[index]! < middleY) index += 1;
  return index;
}
