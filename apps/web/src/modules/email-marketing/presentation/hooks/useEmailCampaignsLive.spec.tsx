import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import { act, renderHook } from "@testing-library/react";
import {
  QueryClient,
  QueryClientProvider,
  useInfiniteQuery,
} from "@tanstack/react-query";
import { fakeLiveEvents } from "@/test/liveEvents";
import { queryKeys } from "@/core/query/queryKeys";

vi.mock("@/core/di/repositories", () => ({ repositories: {} }));

const { useEmailCampaignsLive } = await import("./useEmailCampaigns");

const CAMPAIGN = { type: "email_campaign.updated", deviceId: null, campaignId: "c1" } as const;

/** The recipients of c1 on screen, with two pages loaded. */
function useRecipientsOnScreen() {
  return useInfiniteQuery({
    queryKey: queryKeys.emailMarketing.recipients("c1", null),
    queryFn: ({ pageParam }) => ({ page: pageParam }),
    initialPageParam: 0,
    getNextPageParam: (page: { page: number }) => page.page + 1,
    staleTime: Infinity,
  });
}

const setup = ({ withRecipients = false } = {}) => {
  const live = fakeLiveEvents();
  const queryClient = new QueryClient();
  const invalidate = vi.spyOn(queryClient, "invalidateQueries");
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>
      <live.Provider>{children}</live.Provider>
    </QueryClientProvider>
  );
  const view = renderHook(
    () => {
      useEmailCampaignsLive();
      return withRecipients ? useRecipientsOnScreen() : null;
    },
    { wrapper },
  );
  const keys = () => invalidate.mock.calls.map(([filters]) => filters?.queryKey);
  return { live, invalidate, keys, queryClient, view };
};

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
});
afterEach(() => {
  vi.useRealTimers();
});

describe("useEmailCampaignsLive", () => {
  it("reads the list, the contacts' campaign filter, the quota and the campaign again on its change", () => {
    const { live, keys } = setup();
    live.emit(CAMPAIGN);
    expect(keys()).toEqual([
      queryKeys.emailMarketing.campaignList(null),
      queryKeys.contacts.campaignOptions(),
      queryKeys.emailMarketing.quota(),
      queryKeys.emailMarketing.campaign("c1"),
      // Not on screen: only marked stale.
      queryKeys.emailMarketing.campaignRecipients("c1"),
    ]);
  });

  it("marks the recipients off screen stale without reading them", () => {
    const { live, invalidate } = setup();
    live.emit(CAMPAIGN);
    expect(invalidate).toHaveBeenLastCalledWith({
      queryKey: queryKeys.emailMarketing.campaignRecipients("c1"),
      refetchType: "none",
    });
  });

  it("reads only the first page of the recipients on screen", async () => {
    const { live, view, queryClient } = setup({ withRecipients: true });
    await vi.waitFor(() => expect(view.result.current?.data?.pages).toHaveLength(1));
    await act(async () => {
      await view.result.current!.fetchNextPage();
    });
    await vi.waitFor(() => expect(view.result.current?.data?.pages).toHaveLength(2));

    live.emit(CAMPAIGN);
    expect(
      queryClient.getQueryData<{ pages: unknown[] }>(
        queryKeys.emailMarketing.recipients("c1", null),
      )?.pages,
    ).toHaveLength(1);
    await vi.waitFor(() => expect(view.result.current?.isFetching).toBe(false));
    expect(view.result.current?.data?.pages).toEqual([{ page: 0 }]);
  });

  it("reads each at most once per 2 s in a burst, and once more at its end", () => {
    const { live, invalidate } = setup();
    for (let i = 0; i < 10; i += 1) live.emit(CAMPAIGN);
    expect(invalidate).toHaveBeenCalledTimes(5);
    act(() => vi.advanceTimersByTime(2000));
    expect(invalidate).toHaveBeenCalledTimes(10);
  });

  it("drops a pending read when the page goes away", () => {
    const { live, invalidate, view } = setup();
    live.emit(CAMPAIGN);
    live.emit(CAMPAIGN);
    view.unmount();
    act(() => vi.advanceTimersByTime(5000));
    expect(invalidate).toHaveBeenCalledTimes(5);
  });

  it("ignores the other events, and reads everything again on a resync", () => {
    const { live, keys } = setup();
    live.emit({ type: "chat.updated", chatId: "x" });
    expect(keys()).toEqual([]);
    live.resync();
    expect(keys()).toEqual([
      queryKeys.emailMarketing.campaigns(),
      queryKeys.emailMarketing.quota(),
      queryKeys.contacts.campaignOptions(),
    ]);
  });
});
