import { describe, expect, it } from "vitest";
import type { InfiniteData } from "@tanstack/react-query";
import type { DealCard, DealPage } from "@/modules/pipeline/domain/entities/Pipeline";
import { dropPlace, withCardMoved } from "./dealMove";

const card = (id: string) => ({ id }) as DealCard;
const pages = (...columns: string[][]): InfiniteData<DealPage, string | null> => ({
  pages: columns.map((ids, i) => ({ deals: ids.map(card), nextCursor: i < columns.length - 1 ? "c" : null })),
  pageParams: columns.map((_, i) => (i === 0 ? null : "c")),
});
const ids = (data: InfiniteData<DealPage, string | null>) => data.pages.map((page) => page.deals.map((deal) => deal.id));

describe("dropPlace", () => {
  it("takes the place of the card it is over in its own column", () => {
    expect(dropPlace(["a", "b", "c", "d"], "a", 2)).toEqual({ index: 2, beforeId: "c", afterId: "d" });
    expect(dropPlace(["a", "b", "c", "d"], "d", 0)).toEqual({ index: 0, afterId: "a" });
  });

  it("goes before the card it is over in another column, or to its end", () => {
    expect(dropPlace(["x", "y"], "a", 1)).toEqual({ index: 1, beforeId: "x", afterId: "y" });
    expect(dropPlace(["x", "y"], "a", null)).toEqual({ index: 2, beforeId: "y" });
    expect(dropPlace([], "a", null)).toEqual({ index: 0 });
  });
});

describe("withCardMoved", () => {
  it("takes the card out of its column", () => {
    expect(ids(withCardMoved(pages(["a", "b"], ["c"]), card("b"), null))).toEqual([["a"], ["c"]]);
  });

  it("puts it at its place across the pages, or at the end", () => {
    expect(ids(withCardMoved(pages(["a", "b"], ["c"]), card("z"), 3))).toEqual([["a", "b"], ["c", "z"]]);
    expect(ids(withCardMoved(pages(["a", "b"], ["c"]), card("z"), 1))).toEqual([["a", "z", "b"], ["c"]]);
    expect(ids(withCardMoved(pages(["a", "b", "c"]), card("a"), 2))).toEqual([["b", "c", "a"]]);
  });
});
