import { memo, useLayoutEffect, useRef, type KeyboardEvent } from "react";
import { Box } from "@chakra-ui/react";
import { useSortable } from "@dnd-kit/sortable";
import gsap from "gsap";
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
  /** The line that says the dragged card goes right before or after this one. */
  dropEdge?: "before" | "after";
}

/** The space between two cards (the column's gap), where the line sits. */
const GAP_PX = 8;

/** A card that can be dragged, by pointer, touch or keyboard (focus it, space
 *  to pick it up, arrows, space to drop, escape to cancel). While dragged it
 *  folds away; dropped, it glides from where it was let go to its place. */
export const SortableDealCard = memo(function SortableDealCard({
  deal,
  now,
  dropEdge,
  ...actions
}: SortableDealCardProps) {
  const { attributes, listeners, setNodeRef, index } = useSortable({
    id: deal.id,
    data: { type: "card", deal, stageId: deal.stageId } satisfies DragData,
  });
  const { draggingId, landing, onLanded } = useDragFeedback();
  const node = useRef<HTMLDivElement | null>(null);
  const line = useRef<HTMLDivElement | null>(null);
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

  useLayoutEffect(() => {
    if (!line.current || !dropEdge) return;
    gsap.fromTo(
      line.current,
      { scaleX: 0.4, opacity: 0 },
      { scaleX: 1, opacity: 1, duration: 0.2, ease: "power2.out" },
    );
  }, [dropEdge]);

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
      _focusVisible={{ outline: "2px solid", outlineColor: "border.focus", outlineOffset: "2px" }}
      {...attributes}
      {...listeners}
      onKeyDown={onKeyDown}
      data-cy="pipeline-deal-drag"
    >
      {dropEdge ? (
        <Box
          ref={line}
          aria-hidden
          position="absolute"
          insetX="1"
          h="3px"
          borderRadius="full"
          bg="text.primary"
          pointerEvents="none"
          zIndex={1}
          transformOrigin="center"
          {...(dropEdge === "before" ? { top: `-${GAP_PX / 2 + 2}px` } : { bottom: `-${GAP_PX / 2 + 2}px` })}
          _before={{
            content: '""',
            position: "absolute",
            left: "-3px",
            top: "-2.5px",
            boxSize: "8px",
            borderRadius: "full",
            borderWidth: "2px",
            borderColor: "text.primary",
            bg: "bg.surface",
          }}
          data-cy="pipeline-drop-line"
        />
      ) : null}
      <DealCardView deal={deal} now={now} {...actions} />
    </Box>
  );
});
