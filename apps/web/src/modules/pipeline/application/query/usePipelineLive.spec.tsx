import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import { act, renderHook } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { queryKeys } from "@/core/query/queryKeys";
import type { DealCard } from "@/modules/pipeline/domain/entities/Pipeline";
import { fakeLiveEvents } from "@/test/liveEvents";

const repositories = vi.hoisted(() => ({ pipeline: { moveDeal: vi.fn() } }));
vi.mock("@/core/di/repositories", () => ({ repositories }));
vi.mock("@/core/query/useErrorHandler", () => ({ useErrorHandler: () => ({ handleError: vi.fn() }) }));

const { LIVE_DEALS_DEBOUNCE_MS, useMoveDeal, usePipelineLive } = await import("./usePipelineDeals");

const DEALS = { type: "deal.updated", deviceId: null, pipelineId: "p1" } as const;

function setup() {
  const live = fakeLiveEvents();
  const queryClient = new QueryClient();
  const invalidate = vi.spyOn(queryClient, "invalidateQueries").mockResolvedValue();
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>
      <live.Provider>{children}</live.Provider>
    </QueryClientProvider>
  );
  const { result } = renderHook(
    () => {
      usePipelineLive("p1");
      return useMoveDeal("p1", {}, "manual");
    },
    { wrapper },
  );
  const keys = () => invalidate.mock.calls.map(([filters]) => filters?.queryKey);
  const wait = () => act(() => vi.advanceTimersByTimeAsync(LIVE_DEALS_DEBOUNCE_MS));
  return { live, keys, wait, move: result };
}

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  repositories.pipeline.moveDeal.mockReset();
});
afterEach(() => {
  vi.useRealTimers();
});

describe("usePipelineLive", () => {
  it("reads the open origin once a burst of its notices stops", async () => {
    const { live, keys, wait } = setup();
    live.emit(DEALS);
    live.emit(DEALS);
    live.emit(DEALS);
    expect(keys()).toEqual([]);
    await wait();
    expect(keys()).toEqual([
      queryKeys.pipeline.deals("p1"),
      queryKeys.pipeline.groups(),
      queryKeys.pipeline.detail("p1"),
    ]);
  });

  it("only refreshes the selector for another origin, and nothing for other events", async () => {
    const { live, keys, wait } = setup();
    live.emit({ ...DEALS, pipelineId: "p2" });
    live.emit({ type: "chat.updated" });
    await wait();
    expect(keys()).toEqual([queryKeys.pipeline.groups()]);
  });

  it("ignores the echo of its own drag while it waits for the server", async () => {
    repositories.pipeline.moveDeal.mockReturnValue(new Promise(() => undefined));
    const { live, keys, wait, move } = setup();
    act(() =>
      move.current.mutate({
        deal: { id: "d1", stageId: "s0", status: "OPEN" } as DealCard,
        toStageId: "s1",
        place: { index: 0 },
      }),
    );
    live.emit(DEALS);
    await wait();
    expect(keys()).toEqual([]);
  });

  it("reads the open origin again when the stream may have missed notices", async () => {
    const { live, keys, wait } = setup();
    live.resync();
    await wait();
    expect(keys()).toContainEqual(queryKeys.pipeline.deals("p1"));
  });
});
