import type { InfiniteData } from "@tanstack/react-query";
import type { DealCard, DealPage } from "@/modules/pipeline/domain/entities/Pipeline";

/** Where a dropped card lands in its column, and the cards around it there:
 *  what the server is told (never a position). */
export interface DropPlace {
  index: number;
  beforeId?: string;
  afterId?: string;
}

/**
 * The place of `activeId` dropped on the card at `overIndex` of `items` (the
 * ids of the target column as shown), or on the column itself (`null`: its
 * end). In its own column the card takes the place of the one it is over; in
 * another it goes right before it.
 */
export function dropPlace(
  items: readonly string[],
  activeId: string,
  overIndex: number | null,
): DropPlace {
  const rest = items.filter((id) => id !== activeId);
  const index = overIndex === null ? rest.length : Math.min(overIndex, rest.length);
  const beforeId = rest[index - 1];
  const afterId = rest[index];
  return {
    index,
    ...(beforeId ? { beforeId } : {}),
    ...(afterId ? { afterId } : {}),
  };
}

/** A column's pages with `deal` taken out and, when `index` is given, put
 *  back at that place of the column (`deal` as given). */
export function withCardMoved(
  data: InfiniteData<DealPage, string | null>,
  deal: DealCard,
  index: number | null,
): InfiniteData<DealPage, string | null> {
  const pages = data.pages.map((page) => ({
    ...page,
    deals: page.deals.filter((item) => item.id !== deal.id),
  }));
  if (index !== null) {
    let left = index;
    const at = pages.findIndex((page) => {
      if (left <= page.deals.length) return true;
      left -= page.deals.length;
      return false;
    });
    const page = pages[at === -1 ? pages.length - 1 : at];
    if (page) page.deals.splice(at === -1 ? page.deals.length : left, 0, deal);
  }
  return { ...data, pages };
}
