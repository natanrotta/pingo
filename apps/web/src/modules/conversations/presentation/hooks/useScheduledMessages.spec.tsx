import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { LiveEventDTO } from "@pingo/shared-types";
import { queryKeys } from "@/core/query/queryKeys";
import {
  LiveEventsContext,
  type LiveEventsListener,
} from "@/shared/contexts/liveEventsContext";
import type { ScheduledMessage } from "@/modules/conversations/domain/entities/ScheduledMessage";

const { scheduledMessages, notify } = vi.hoisted(() => ({
  scheduledMessages: {
    list: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    cancel: vi.fn(),
  },
  notify: { showError: vi.fn(), showSuccess: vi.fn() },
}));
vi.mock("@/core/di/repositories", () => ({
  repositories: { scheduledMessages },
}));
vi.mock("@/shared/hooks/useNotify", () => ({ useNotify: () => notify }));

const {
  useCancelScheduledMessage,
  useScheduleMessage,
  useScheduledMessages,
  useUpdateScheduledMessage,
} = await import("./useScheduledMessages");

const NOW = new Date("2026-12-12T12:00:00.000Z");
const make = (overrides: Partial<ScheduledMessage> = {}): ScheduledMessage => ({
  id: "s1",
  chatId: "c1",
  deviceId: "d1",
  author: { type: "user", id: "u1", name: "Bia" },
  cancelOnReply: false,
  body: "Bom dia!",
  scheduledAt: "2026-12-12T13:00:00.000Z",
  status: "SCHEDULED",
  messageId: null,
  error: null,
  createdAt: "2026-12-12T10:00:00.000Z",
  ...overrides,
});

function setup() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const listeners = new Set<LiveEventsListener>();
  const live = {
    subscribe: (listener: LiveEventsListener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>
      <LiveEventsContext.Provider value={live as never}>
        {children}
      </LiveEventsContext.Provider>
    </QueryClientProvider>
  );
  const emit = (event: Partial<LiveEventDTO>) =>
    listeners.forEach((listener) => listener.onEvent?.(event as LiveEventDTO));
  const resync = () => listeners.forEach((listener) => listener.onResync?.());
  const invalidate = vi.spyOn(client, "invalidateQueries");
  return { client, wrapper, emit, resync, invalidate };
}

beforeEach(() => {
  vi.resetAllMocks();
  scheduledMessages.list.mockResolvedValue([make()]);
});
afterEach(() => {
  vi.useRealTimers();
});

describe("useScheduledMessages", () => {
  it("reads the chat's scheduled messages", async () => {
    const { wrapper } = setup();
    const { result } = renderHook(() => useScheduledMessages("c1"), {
      wrapper,
    });
    await waitFor(() => expect(result.current.items).toEqual([make()]));
    expect(scheduledMessages.list).toHaveBeenCalledWith(
      "c1",
      expect.anything(),
    );
  });

  it("reads again when the chat gets a new message, and only this chat", async () => {
    const { wrapper, emit } = setup();
    const { result } = renderHook(() => useScheduledMessages("c1"), {
      wrapper,
    });
    await waitFor(() => expect(result.current.items).toHaveLength(1));

    act(() => emit({ type: "message.created", chatId: "other" }));
    act(() => emit({ type: "message.updated", chatId: "c1" }));
    expect(scheduledMessages.list).toHaveBeenCalledTimes(1);

    scheduledMessages.list.mockResolvedValue([]);
    act(() => emit({ type: "message.created", chatId: "c1" }));
    await waitFor(() => expect(result.current.items).toEqual([]));
    expect(scheduledMessages.list).toHaveBeenCalledTimes(2);
  });

  it("does not read on a new message while the chat has nothing scheduled", async () => {
    scheduledMessages.list.mockResolvedValue([]);
    const { wrapper, emit } = setup();
    renderHook(() => useScheduledMessages("c1"), { wrapper });
    await waitFor(() => expect(scheduledMessages.list).toHaveBeenCalled());
    act(() => emit({ type: "message.created", chatId: "c1" }));
    expect(scheduledMessages.list).toHaveBeenCalledTimes(1);
  });

  it("reads again when the chat changes: an agent may have scheduled the first one", async () => {
    scheduledMessages.list.mockResolvedValue([]);
    const { wrapper, emit } = setup();
    const { result } = renderHook(() => useScheduledMessages("c1"), {
      wrapper,
    });
    await waitFor(() => expect(scheduledMessages.list).toHaveBeenCalled());
    scheduledMessages.list.mockResolvedValue([make()]);
    act(() => emit({ type: "chat.updated", chatId: "c1" }));
    await waitFor(() => expect(result.current.items).toHaveLength(1));
  });

  it("reads again after the stream comes back", async () => {
    const { wrapper, resync } = setup();
    renderHook(() => useScheduledMessages("c1"), { wrapper });
    await waitFor(() => expect(scheduledMessages.list).toHaveBeenCalled());
    act(() => resync());
    await waitFor(() =>
      expect(scheduledMessages.list).toHaveBeenCalledTimes(2),
    );
  });

  it("reads again shortly after the next message's time comes", async () => {
    vi.useFakeTimers({ now: NOW, shouldAdvanceTime: true });
    const { wrapper } = setup();
    const { result } = renderHook(() => useScheduledMessages("c1"), {
      wrapper,
    });
    await waitFor(() => expect(result.current.items).toHaveLength(1));

    await act(() => vi.advanceTimersByTimeAsync(3600_000));
    expect(scheduledMessages.list).toHaveBeenCalledTimes(1);

    scheduledMessages.list.mockResolvedValue([]);
    await act(() => vi.advanceTimersByTimeAsync(5000));
    await waitFor(() => expect(result.current.items).toEqual([]));
  });

  it("keeps reading every 15 s while one is past its time and not settled", async () => {
    vi.useFakeTimers({ now: NOW, shouldAdvanceTime: true });
    scheduledMessages.list.mockResolvedValue([
      make({ scheduledAt: "2026-12-12T11:59:00.000Z" }),
    ]);
    const { wrapper } = setup();
    const { result } = renderHook(() => useScheduledMessages("c1"), {
      wrapper,
    });
    await waitFor(() => expect(result.current.items).toHaveLength(1));
    await act(() => vi.advanceTimersByTimeAsync(15_500));
    await waitFor(() =>
      expect(scheduledMessages.list).toHaveBeenCalledTimes(2),
    );
  });
});

describe("the changes of a scheduled message", () => {
  const scheduledKey = {
    queryKey: queryKeys.conversations.scheduled("c1"),
    exact: true,
  };

  it("schedules a text for the chat and reads only its list again", async () => {
    scheduledMessages.create.mockResolvedValue(make());
    const { wrapper, invalidate } = setup();
    const { result } = renderHook(() => useScheduleMessage("c1"), { wrapper });
    const draft = {
      body: "oi",
      scheduledAt: "2026-12-12T13:00:00.000Z",
      cancelOnReply: false,
    };
    await act(() => result.current.mutateAsync(draft));
    expect(scheduledMessages.create).toHaveBeenCalledWith("c1", draft);
    expect(invalidate.mock.calls).toEqual([[scheduledKey]]);
  });

  it("edits one by its id", async () => {
    scheduledMessages.update.mockResolvedValue(make({ body: "novo" }));
    const { wrapper, invalidate } = setup();
    const { result } = renderHook(() => useUpdateScheduledMessage("c1"), {
      wrapper,
    });
    await act(() => result.current.mutateAsync({ id: "s1", body: "novo" }));
    expect(scheduledMessages.update).toHaveBeenCalledWith("s1", {
      body: "novo",
    });
    expect(invalidate.mock.calls).toEqual([[scheduledKey]]);
  });

  it("says a refusal and reads the list again: the message may be gone", async () => {
    const refusal = new Error("já enviada");
    scheduledMessages.cancel.mockRejectedValue(refusal);
    const { wrapper, invalidate } = setup();
    const { result } = renderHook(() => useCancelScheduledMessage("c1"), {
      wrapper,
    });
    await act(async () => {
      await result.current.mutateAsync("s1").catch(() => undefined);
    });
    expect(scheduledMessages.cancel).toHaveBeenCalledWith("s1");
    expect(notify.showError).toHaveBeenCalledWith(refusal, undefined);
    expect(invalidate.mock.calls).toEqual([[scheduledKey]]);
  });
});
