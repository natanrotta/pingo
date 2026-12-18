import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { AppError } from "@/core/errors/AppError";
import { queryKeys } from "@/core/query/queryKeys";
import { makeContact } from "@/test/factories";

const repositories = vi.hoisted(() => ({
  contacts: { get: vi.fn(), update: vi.fn(), bulk: vi.fn() },
  tags: { update: vi.fn(), delete: vi.fn() },
}));
vi.mock("@/core/di/repositories", () => ({ repositories }));
vi.mock("@/core/query/useErrorHandler", () => ({
  useErrorHandler: () => ({ handleError: vi.fn() }),
}));

const { useBulkContacts, useContact, useUpdateContact } =
  await import("./useContacts");
const { useDeleteTag, useUpdateTag } = await import("./useTags");

function setup() {
  const client = new QueryClient({
    // Retries on by default: `useContact` decides for itself.
    defaultOptions: { queries: { retry: 3, retryDelay: 0 } },
  });
  const invalidated = vi.spyOn(client, "invalidateQueries");
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  const keys = () =>
    invalidated.mock.calls.map(([filters]) => filters?.queryKey);
  return { wrapper, keys };
}

beforeEach(() => {
  vi.resetAllMocks();
});

describe("useContact", () => {
  it("aborts the request when the last consumer leaves", async () => {
    repositories.contacts.get.mockImplementation(() => new Promise(() => {}));
    const { wrapper } = setup();
    const { unmount } = renderHook(() => useContact("c1"), { wrapper });
    const signal = repositories.contacts.get.mock.calls[0]![1] as AbortSignal;
    expect(signal.aborted).toBe(false);
    unmount();
    expect(signal.aborted).toBe(true);
  });

  it("does not ask again for a contact that is gone", async () => {
    repositories.contacts.get.mockRejectedValue(
      new AppError("Contact not found", "NOT_FOUND", 404),
    );
    const { wrapper } = setup();
    const { result } = renderHook(() => useContact("c1"), { wrapper });
    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(repositories.contacts.get).toHaveBeenCalledTimes(1);
  });

  it("asks again after a failure of the server", async () => {
    repositories.contacts.get
      .mockRejectedValueOnce(new AppError("boom", "INTERNAL", 500))
      .mockResolvedValue(makeContact());
    const { wrapper } = setup();
    const { result } = renderHook(() => useContact("c1"), { wrapper });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(repositories.contacts.get).toHaveBeenCalledTimes(2);
  });
});

describe("what a change reads again", () => {
  it("a contact saved: the lists and that contact, not every contact", async () => {
    repositories.contacts.update.mockResolvedValue(makeContact());
    const { wrapper, keys } = setup();
    const { result } = renderHook(() => useUpdateContact(), { wrapper });
    await act(() =>
      result.current.mutateAsync({ id: "c1", input: { name: "Ana" } }),
    );
    expect(keys()).toEqual(
      expect.arrayContaining([
        queryKeys.contacts.lists(),
        queryKeys.contacts.detail("c1"),
      ]),
    );
    expect(keys()).not.toContainEqual(queryKeys.contacts.all);
    expect(keys()).not.toContainEqual(queryKeys.contacts.details());
  });

  it("a bulk action: the lists and every contact read on its own", async () => {
    repositories.contacts.bulk.mockResolvedValue({ affected: 2 });
    const { wrapper, keys } = setup();
    const { result } = renderHook(() => useBulkContacts(), { wrapper });
    await act(() =>
      result.current.mutateAsync({
        contactIds: ["c1", "c2"],
        action: "delete",
      }),
    );
    await waitFor(() =>
      expect(keys()).toEqual(
        expect.arrayContaining([
          queryKeys.contacts.lists(),
          queryKeys.contacts.details(),
        ]),
      ),
    );
    expect(keys()).not.toContainEqual(queryKeys.contacts.all);
  });

  const tagChange = async (change: () => Promise<unknown>) => {
    const { keys } = harness;
    await act(change);
    expect(keys()).toEqual(
      expect.arrayContaining([
        queryKeys.contacts.lists(),
        queryKeys.contacts.details(),
      ]),
    );
  };
  let harness: ReturnType<typeof setup>;
  beforeEach(() => {
    harness = setup();
  });

  it("a tag renamed: the lists and every contact read on its own", async () => {
    repositories.tags.update.mockResolvedValue({});
    const { result } = renderHook(() => useUpdateTag(), {
      wrapper: harness.wrapper,
    });
    await tagChange(() =>
      result.current.mutateAsync({ id: "t1", input: { label: "VIP" } }),
    );
  });

  it("a tag deleted: the lists and every contact read on its own", async () => {
    repositories.tags.delete.mockResolvedValue(undefined);
    const { result } = renderHook(() => useDeleteTag(), {
      wrapper: harness.wrapper,
    });
    await tagChange(() => result.current.mutateAsync("t1"));
  });
});
