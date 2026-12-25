import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { queryKeys } from "@/core/query/queryKeys";
import { makeAiAction, makeAiActionDetail } from "@/test/factories";

const aiActions = vi.hoisted(() => ({
  list: vi.fn(),
  getById: vi.fn(),
  summary: vi.fn(),
  assume: vi.fn(),
  approve: vi.fn(),
  refuse: vi.fn(),
  adjust: vi.fn(),
  close: vi.fn(),
  confirm: vi.fn(),
  retry: vi.fn(),
}));
vi.mock("@/core/di/repositories", () => ({ repositories: { aiActions } }));

const handleError = vi.fn();
vi.mock("@/core/query/useErrorHandler", () => ({
  useErrorHandler: () => ({ handleError }),
}));

const {
  AI_ACTIONS_POLL_MS,
  useAiAction,
  useAiActionsList,
  useAiSummary,
  RUN_POLL_MS,
  useAnswerAiAction,
  useFollowAiActionRun,
} = await import("./useAiActions");

function setup() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const invalidate = vi.spyOn(client, "invalidateQueries");
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  return { client, invalidate, wrapper };
}

const keys = queryKeys.aiActions;

beforeEach(() => {
  vi.clearAllMocks();
});

describe("useAiSummary", () => {
  it("reads the count under its own key and keeps reading it", async () => {
    aiActions.summary.mockResolvedValue({ pending: 3 });
    const { client, wrapper } = setup();
    const { result } = renderHook(() => useAiSummary(), { wrapper });

    await waitFor(() => expect(result.current.data).toEqual({ pending: 3 }));
    const [query] = client
      .getQueryCache()
      .findAll({ queryKey: keys.summary() });
    expect(
      (query?.observers[0]?.options as { refetchInterval?: unknown })
        .refetchInterval,
    ).toBe(AI_ACTIONS_POLL_MS);
  });
});

describe("useAiActionsList", () => {
  it("asks for the tab under the filter, then for the next page by its cursor", async () => {
    aiActions.list
      .mockResolvedValueOnce({
        items: [makeAiAction({ id: "ac1" })],
        nextCursor: "c2",
      })
      .mockResolvedValueOnce({
        items: [makeAiAction({ id: "ac2" })],
        nextCursor: null,
      });
    const filter = { agentIds: ["a1"] };
    const { wrapper } = setup();
    const { result } = renderHook(() => useAiActionsList("history", filter), {
      wrapper,
    });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(aiActions.list).toHaveBeenCalledWith(
      { tab: "history", agentIds: ["a1"] },
      expect.anything(),
    );
    expect(result.current.hasNextPage).toBe(true);

    await act(() => result.current.fetchNextPage());
    expect(aiActions.list).toHaveBeenLastCalledWith(
      { tab: "history", agentIds: ["a1"], cursor: "c2" },
      expect.anything(),
    );
    await waitFor(() => expect(result.current.hasNextPage).toBe(false));
    expect(
      result.current.data?.pages.flatMap((page) =>
        page.items.map(({ id }) => id),
      ),
    ).toEqual(["ac1", "ac2"]);
  });

  it("keeps Pendentes fresh on an interval, and leaves Histórico alone", async () => {
    aiActions.list.mockResolvedValue({ items: [], nextCursor: null });
    const { client, wrapper } = setup();
    renderHook(() => useAiActionsList("pending", {}), { wrapper });
    renderHook(() => useAiActionsList("history", {}), { wrapper });
    await waitFor(() => expect(aiActions.list).toHaveBeenCalledTimes(2));

    const interval = (tab: string) => {
      const query = client
        .getQueryCache()
        .find({ queryKey: keys.actions(tab, {}) });
      const every = query?.observers[0]?.options.refetchInterval as unknown as (
        query: unknown,
      ) => number | false;
      return every(query);
    };
    expect(interval("pending")).toBe(AI_ACTIONS_POLL_MS);
    expect(interval("history")).toBe(false);

    // Something approved is running: its end shows up in seconds.
    act(() => {
      client.setQueryData(keys.actions("pending", {}), {
        pages: [
          { items: [makeAiAction({ status: "approved" })], nextCursor: null },
        ],
        pageParams: [null],
      });
    });
    expect(interval("pending")).toBe(RUN_POLL_MS);
  });
});

describe("useAiAction", () => {
  it("reads an action only once it has an id", async () => {
    aiActions.getById.mockResolvedValue(makeAiActionDetail({ id: "ac1" }));
    const { wrapper } = setup();
    const { result, rerender } = renderHook(
      ({ id }: { id: string | null }) => useAiAction(id),
      { wrapper, initialProps: { id: null as string | null } },
    );
    expect(aiActions.getById).not.toHaveBeenCalled();

    rerender({ id: "ac1" });
    await waitFor(() => expect(result.current.data?.id).toBe("ac1"));
    expect(aiActions.getById).toHaveBeenCalledWith("ac1", expect.anything());
  });
});

describe("useAiAction while it runs", () => {
  it("reads an approved action again until it ends", async () => {
    const { client, wrapper } = setup();
    aiActions.getById.mockResolvedValue(
      makeAiActionDetail({ id: "ac1", status: "executing" }),
    );
    const { result } = renderHook(() => useAiAction("ac1"), { wrapper });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    const query = client.getQueryCache().find({ queryKey: keys.action("ac1") });
    const interval = query?.observers[0]?.options
      .refetchInterval as unknown as (query: unknown) => number | false;
    expect(interval(query)).toBe(RUN_POLL_MS);
    act(() => {
      client.setQueryData(
        keys.action("ac1"),
        makeAiActionDetail({ id: "ac1", status: "executed" }),
      );
    });
    expect(interval(query)).toBe(false);
  });
});

describe.each([
  ["approve", "approved"],
  ["refuse", "refused"],
  ["assume", "handoff_assumed"],
  ["close", "handoff_closed"],
  ["confirm", "executed"],
  ["retry", "approved"],
] as const)("the %s answer", (decision, status) => {
  it("puts the result in the open action and reads the lists, the badge and the agents again", async () => {
    const detail = makeAiActionDetail({ id: "ac1", status });
    aiActions[decision].mockResolvedValue(detail);
    const { client, invalidate, wrapper } = setup();
    const { result } = renderHook(() => useAnswerAiAction(), { wrapper });

    await act(() => result.current.mutateAsync({ id: "ac1", decision }));

    expect(aiActions[decision]).toHaveBeenCalledWith("ac1");
    expect(client.getQueryData(keys.action("ac1"))).toEqual(detail);
    expect(invalidate).toHaveBeenCalledWith({ queryKey: keys.actionLists() });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: keys.summary() });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: keys.agents() });
    expect(handleError).not.toHaveBeenCalled();
  });

  it("says what went wrong and reads everything again when someone answered first", async () => {
    const error = new Error("AI_ACTION_NOT_PENDING");
    aiActions[decision].mockRejectedValue(error);
    const { invalidate, wrapper } = setup();
    const { result } = renderHook(() => useAnswerAiAction(), { wrapper });

    await act(() =>
      result.current
        .mutateAsync({ id: "ac1", decision })
        .catch(() => undefined),
    );

    expect(handleError).toHaveBeenCalledWith(error);
    expect(invalidate).toHaveBeenCalledWith({ queryKey: keys.action("ac1") });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: keys.actionLists() });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: keys.summary() });
  });
});

describe("the adjust answer", () => {
  it("goes with what the agent has to change", async () => {
    aiActions.adjust.mockResolvedValue(makeAiActionDetail({ id: "ac1" }));
    const { wrapper } = setup();
    const { result } = renderHook(() => useAnswerAiAction(), { wrapper });

    await act(() =>
      result.current.mutateAsync({
        id: "ac1",
        decision: "adjust",
        reason: "10%",
      }),
    );

    expect(aiActions.adjust).toHaveBeenCalledWith("ac1", "10%");
  });
});

describe("useFollowAiActionRun", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("waits for the action to end, reads the lists again and gives back how", async () => {
    vi.useFakeTimers();
    const ended = makeAiActionDetail({ id: "ac1", status: "failed" });
    aiActions.getById
      .mockResolvedValueOnce(
        makeAiActionDetail({ id: "ac1", status: "executing" }),
      )
      .mockResolvedValueOnce(ended);
    const { invalidate, wrapper } = setup();
    const { result } = renderHook(() => useFollowAiActionRun(), { wrapper });

    const run = result.current("ac1");
    await vi.advanceTimersByTimeAsync(RUN_POLL_MS);
    expect(invalidate).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(RUN_POLL_MS);

    await expect(run).resolves.toEqual(ended);
    expect(aiActions.getById).toHaveBeenCalledTimes(2);
    expect(invalidate).toHaveBeenCalledWith({ queryKey: keys.actionLists() });
  });

  it("goes on after a check that failed", async () => {
    vi.useFakeTimers();
    const ended = makeAiActionDetail({ id: "ac1", status: "failed" });
    aiActions.getById
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValueOnce(ended);
    const { wrapper } = setup();
    const { result } = renderHook(() => useFollowAiActionRun(), { wrapper });

    const run = result.current("ac1");
    await vi.advanceTimersByTimeAsync(2 * RUN_POLL_MS);

    await expect(run).resolves.toEqual(ended);
  });

  it("gives up when the action cannot be read", async () => {
    vi.useFakeTimers();
    aiActions.getById.mockRejectedValue(new Error("gone"));
    const { wrapper } = setup();
    const { result } = renderHook(() => useFollowAiActionRun(), { wrapper });

    const run = result.current("ac1");
    await vi.advanceTimersByTimeAsync(10 * RUN_POLL_MS);

    await expect(run).resolves.toBeNull();
    expect(aiActions.getById).toHaveBeenCalledTimes(5);
  });
});

describe("the keys of the lists", () => {
  it("sit under one prefix, so an answer reaches both tabs and every filter", () => {
    const prefix = keys.actionLists();
    for (const key of [
      keys.actions("pending", {}),
      keys.actions("history", { agentIds: ["a1"] }),
    ]) {
      expect(key.slice(0, prefix.length)).toEqual([...prefix]);
    }
    expect(keys.action("ac1").slice(0, prefix.length)).not.toEqual([...prefix]);
  });
});
