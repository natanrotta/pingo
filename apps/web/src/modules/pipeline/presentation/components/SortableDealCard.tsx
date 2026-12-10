import { type KeyboardEvent, memo, type MouseEvent, useLayoutEffect, useRef } from "react";
import { Box } from "@chakra-ui/react";
import { useSortable } from "@dnd-kit/sortable";
import { gsap } from "@/shared/lib/motion/gsapRuntime";
import type { DealCard } from "@/modules/pipeline/domain/entities/Pipeline";
import { type DealActions, DealCardView } from "./DealCardView";
import { useDragFeedback } from "./dragFeedback";

/** What a dragged card or the place under it says about itself. */
export type DragData =
  | { type: "card"; deal: DealCard; stageId: string }
  | { type: "stage"; stageId: string; items: string[] };

interface SortableDealCardProps extends DealActions {
  deal: DealCard;
  now: number;
}

/** The space between two cards (the column's gap). */
const GAP_PX = 8;

/** A card that can be dragged, by pointer, touch or keyboard (focus it, space
 *  to pick it up, arrows, space to drop, escape to cancel). While dragged it
 *  folds away; dropped, it glides from where it was let go to its place. */
export const SortableDealCard = memo(function SortableDealCard({
  deal,
  now,
  ...actions
}: SortableDealCardProps) {
  const { attributes, listeners, setNodeRef, index } = useSortable({
    id: deal.id,
    data: { type: "card", deal, stageId: deal.stageId } satisfies DragData,
  });
  const { draggingId, landing, onLanded, wasJustDragged } = useDragFeedback();
  const node = useRef<HTMLDivElement | null>(null);
  const isDragging = draggingId === deal.id;
  const isMine = landing?.id === deal.id;
  const hasLanded = isMine && deal.stageId === landing.stageId && index === landing.index;
  // Still where it was, its new place not drawn yet: the copy stands in.
  const isWaiting = isMine && !hasLanded;

  const isFolded = useRef(false);

  // Folds away while dragged, so the column closes over it.
  useLayoutEffect(() => {
    const element = node.current;
    if (!element || !isDragging) return undefined;
    isFolded.current = true;
    const tween = gsap.to(element, {
      height: 0,
      opacity: 0,
      marginBottom: -GAP_PX,
      duration: 0.22,
      ease: "power2.inOut",
    });
    return () => {
      tween.kill();
    };
  }, [isDragging]);

  // Neither dragged nor landing any more (the move gave up): unfolded.
  useLayoutEffect(() => {
    const element = node.current;
    if (!element || isDragging || isMine || !isFolded.current) return;
    isFolded.current = false;
    gsap.set(element, { clearProps: "height,opacity,marginBottom" });
  }, [isDragging, isMine]);

  // In its new place: from the copy's box to here.
  useLayoutEffect(() => {
    const element = node.current;
    if (!element || !hasLanded || !landing) return;
    isFolded.current = false;
    gsap.set(element, { clearProps: "height,opacity,marginBottom,transform" });
    const box = element.getBoundingClientRect();
    gsap.fromTo(
      element,
      {
        x: landing.from.left - box.left,
        y: landing.from.top - box.top,
        rotate: 1.5,
        scale: 1.02,
        zIndex: 2,
      },
      {
        x: 0,
        y: 0,
        rotate: 0,
        scale: 1,
        duration: 0.45,
        ease: "power3.out",
        clearProps: "transform,zIndex",
      },
    );
    onLanded(deal.id);
  }, [hasLanded, landing, onLanded, deal.id]);


  // A click anywhere on the card opens the deal; its own buttons (the name,
  // the menu) and the click that ends a drag do their own thing.
  const onClick = (event: MouseEvent<HTMLDivElement>) => {
    if (wasJustDragged()) return;
    const target = event.target as HTMLElement;
    if (target.closest("button, a, [role=menu], [role=menuitem]")) return;
    actions.onOpen(deal);
  };

  // The keys of the buttons inside (the name, the menu) are theirs: only the
  // card itself picks up with the keyboard.
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.target === event.currentTarget) listeners?.onKeyDown?.(event);
  };

  return (
    <Box
      ref={(element: HTMLDivElement | null) => {
        node.current = element;
        setNodeRef(element);
      }}
      position="relative"
      flexShrink={0}
      overflow={isDragging ? "hidden" : undefined}
      visibility={isWaiting ? "hidden" : undefined}
      borderRadius="xl"
      touchAction="manipulation"
      cursor={isDragging ? "grabbing" : "grab"}
      _focusVisible={{ outline: "2px solid", outlineColor: "border.focus", outlineOffset: "-2px" }}
      {...attributes}
      {...listeners}
      onKeyDown={onKeyDown}
      onClick={onClick}
      data-deal-id={deal.id}
      data-cy="pipeline-deal-drag"
    >
      <DealCardView deal={deal} now={now} {...actions} />
    </Box>
  );
});
