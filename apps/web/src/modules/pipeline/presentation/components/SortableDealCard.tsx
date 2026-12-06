import { memo, type KeyboardEvent } from "react";
import { Box } from "@chakra-ui/react";
import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import type { DealCard } from "@/modules/pipeline/domain/entities/Pipeline";
import { type DealActions, DealCardView } from "./DealCardView";

/** What a dragged card or the place under it says about itself. */
export type DragData =
  | { type: "card"; deal: DealCard; stageId: string }
  | { type: "stage"; stageId: string; items: string[] };

interface SortableDealCardProps extends DealActions {
  deal: DealCard;
  now: number;
}

/** A card that can be dragged, by pointer, touch or keyboard (focus it, space
 *  to pick it up, arrows, space to drop, escape to cancel). */
export const SortableDealCard = memo(function SortableDealCard({
  deal,
  now,
  ...actions
}: SortableDealCardProps) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } =
    useSortable({
      id: deal.id,
      data: { type: "card", deal, stageId: deal.stageId } satisfies DragData,
    });
  // The keys of the buttons inside (the name, the menu) are theirs: only the
  // card itself picks up with the keyboard.
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.target === event.currentTarget) listeners?.onKeyDown?.(event);
  };

  return (
    <Box
      ref={setNodeRef}
      transform={CSS.Translate.toString(transform)}
      transition={transition}
      opacity={isDragging ? 0.4 : 1}
      borderRadius="10px"
      touchAction="manipulation"
      cursor="grab"
      _focusVisible={{ outline: "2px solid", outlineColor: "border.focus", outlineOffset: "2px" }}
      {...attributes}
      {...listeners}
      onKeyDown={onKeyDown}
      data-cy="pipeline-deal-drag"
    >
      <DealCardView deal={deal} now={now} {...actions} />
    </Box>
  );
});
