import { beforeEach, describe, expect, it, vi } from "vitest";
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
  useApproveAiAction,
  useAssumeAiAction,
  useRefuseAiAction,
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
    const [query] = client.getQueryCache().findAll({ queryKey: keys.summary() });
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
      result.current.data?.pages.flatMap((page) => page.items.map(({ id }) => id)),
    ).toEqual(["ac1", "ac2"]);
  });

  it("keeps Pendentes fresh on an interval, and leaves Histórico alone", async () => {
    aiActions.list.mockResolvedValue({ items: [], nextCursor: null });
    const { client, wrapper } = setup();
    renderHook(() => useAiActionsList("pending", {}), { wrapper });
    renderHook(() => useAiActionsList("history", {}), { wrapper });
    await waitFor(() => expect(aiActions.list).toHaveBeenCalledTimes(2));

    const interval = (tab: string) =>
      (
        client.getQueryCache().find({ queryKey: keys.actions(tab, {}) })
          ?.observers[0]?.options as { refetchInterval?: unknown }
      ).refetchInterval;
    expect(interval("pending")).toBe(AI_ACTIONS_POLL_MS);
    expect(interval("history")).toBe(false);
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

describe.each([
  ["approve", () => useApproveAiAction(), "approved"],
  ["refuse", () => useRefuseAiAction(), "refused"],
  ["assume", () => useAssumeAiAction(), "handoff_assumed"],
] as const)("the %s answer", (method, useAnswer, status) => {
  it("puts the result in the open action and reads the lists, the badge and the agents again", async () => {
    const detail = makeAiActionDetail({ id: "ac1", status });
    aiActions[method].mockResolvedValue(detail);
    const { client, invalidate, wrapper } = setup();
    const { result } = renderHook(useAnswer, { wrapper });

    await act(() => result.current.mutateAsync("ac1"));

    expect(aiActions[method]).toHaveBeenCalledWith("ac1");
    expect(client.getQueryData(keys.action("ac1"))).toEqual(detail);
    expect(invalidate).toHaveBeenCalledWith({ queryKey: keys.actionLists() });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: keys.summary() });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: keys.agents() });
    expect(handleError).not.toHaveBeenCalled();
  });

  it("says what went wrong and reads everything again when someone answered first", async () => {
    const error = new Error("AI_ACTION_NOT_PENDING");
    aiActions[method].mockRejectedValue(error);
    const { invalidate, wrapper } = setup();
    const { result } = renderHook(useAnswer, { wrapper });

    await act(() => result.current.mutateAsync("ac1").catch(() => undefined));

    expect(handleError).toHaveBeenCalledWith(error);
    expect(invalidate).toHaveBeenCalledWith({ queryKey: keys.action("ac1") });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: keys.actionLists() });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: keys.summary() });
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
