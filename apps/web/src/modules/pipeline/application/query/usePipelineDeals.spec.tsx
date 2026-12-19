import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import { act, renderHook, waitFor } from "@testing-library/react";
import { type InfiniteData, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { queryKeys } from "@/core/query/queryKeys";
import type { DealCard, DealPage, PipelineBoard } from "@/modules/pipeline/domain/entities/Pipeline";

const repositories = vi.hoisted(() => ({ pipeline: { moveDeal: vi.fn() } }));
vi.mock("@/core/di/repositories", () => ({ repositories }));
const handleError = vi.hoisted(() => vi.fn());
vi.mock("@/core/query/useErrorHandler", () => ({ useErrorHandler: () => ({ handleError }) }));

const { useMoveDeal } = await import("./usePipelineDeals");

const card = (id: string, stageId: string) => ({ id, stageId, status: "OPEN" }) as DealCard;
const column = (...deals: DealCard[]): InfiniteData<DealPage, string | null> => ({
  pages: [{ deals, nextCursor: null }],
  pageParams: [null],
});
const idsIn = (client: QueryClient, stageId: string) =>
  client
    .getQueryData<InfiniteData<DealPage, string | null>>(
      queryKeys.pipeline.column("p1", stageId, {}, "manual"),
    )
    ?.pages.flatMap((page) => page.deals.map((deal) => deal.id));

function setup() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const a = card("a", "s0");
  const b = card("b", "s0");
  const x = card("x", "s1");
  client.setQueryData(queryKeys.pipeline.column("p1", "s0", {}, "manual"), column(a, b));
  client.setQueryData(queryKeys.pipeline.column("p1", "s1", {}, "manual"), column(x));
  client.setQueryData<PipelineBoard>(queryKeys.pipeline.board("p1", {}), {
    stages: [
      { stageId: "s0", count: 2 },
      { stageId: "s1", count: 1 },
    ],
    total: 3,
    open: 3,
    won: 0,
    lost: 0,
  });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  const { result } = renderHook(() => useMoveDeal("p1", {}, "manual"), { wrapper });
  return { client, result, a };
}

beforeEach(() => {
  vi.resetAllMocks();
});

describe("useMoveDeal", () => {
  it("moves the card on screen at once, counts included, and tells the server the neighbours", async () => {
    let answer: (deal: DealCard) => void = () => undefined;
    repositories.pipeline.moveDeal.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    const { client, result, a } = setup();

    act(() => result.current.mutate({ deal: a, toStageId: "s1", place: { index: 1, beforeId: "x" } }));

    await waitFor(() => expect(idsIn(client, "s1")).toEqual(["x", "a"]));
    expect(idsIn(client, "s0")).toEqual(["b"]);
    expect(
      client.getQueryData<PipelineBoard>(queryKeys.pipeline.board("p1", {}))?.stages,
    ).toEqual([
      { stageId: "s0", count: 1 },
      { stageId: "s1", count: 2 },
    ]);
    expect(repositories.pipeline.moveDeal).toHaveBeenCalledWith("a", { stageId: "s1", beforeId: "x" });
    answer({ ...a, stageId: "s1" });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
  });

  it("puts everything back when the server refuses", async () => {
    repositories.pipeline.moveDeal.mockRejectedValue(new Error("nope"));
    const { client, result, a } = setup();

    act(() => result.current.mutate({ deal: a, toStageId: "s1", place: { index: 0, afterId: "x" } }));

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(idsIn(client, "s0")).toEqual(["a", "b"]);
    expect(idsIn(client, "s1")).toEqual(["x"]);
    expect(
      client.getQueryData<PipelineBoard>(queryKeys.pipeline.board("p1", {}))?.stages[0]?.count,
    ).toBe(2);
    expect(handleError).toHaveBeenCalled();
  });

  it("opens a closed deal taken out of Concluído on screen, the open drawer and the counts too", async () => {
    repositories.pipeline.moveDeal.mockReturnValue(new Promise(() => undefined));
    const { client, result } = setup();
    const won = { ...card("w", "s0"), status: "WON", closedAt: "2026-01-01" } as DealCard;
    client.setQueryData(queryKeys.pipeline.column("p1", "s0", {}, "manual"), column(won));
    client.setQueryData(queryKeys.pipeline.deal("p1", "w"), won);
    client.setQueryData<PipelineBoard>(queryKeys.pipeline.board("p1", {}), {
      stages: [
        { stageId: "s0", count: 1 },
        { stageId: "s1", count: 1 },
      ],
      total: 2,
      open: 1,
      won: 1,
      lost: 0,
    });

    act(() => result.current.mutate({ deal: won, toStageId: "s1", place: { index: 0 } }));

    await waitFor(() =>
      expect(client.getQueryData<DealCard>(queryKeys.pipeline.deal("p1", "w"))).toMatchObject({
        stageId: "s1",
        status: "OPEN",
        closedAt: null,
      }),
    );
    expect(client.getQueryData<PipelineBoard>(queryKeys.pipeline.board("p1", {}))).toMatchObject({
      open: 2,
      won: 0,
    });
  });
});
