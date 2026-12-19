import { act } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "@/test/render";
import { LoadMoreFooter } from "./LoadMoreFooter";

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("stops observing a failed page and waits for an explicit retry", async () => {
  const observe = vi.fn();
  const disconnect = vi.fn();
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      observe = observe;
      disconnect = disconnect;
    },
  );
  const load = vi.fn();
  const view = renderWithProviders(
    <LoadMoreFooter isLoading={false} failed={false} onLoadMore={load} />,
  );
  expect(observe).toHaveBeenCalledTimes(1);
  view.rerender(<LoadMoreFooter isLoading={false} failed onLoadMore={load} />);
  expect(disconnect).toHaveBeenCalled();
  expect(observe).toHaveBeenCalledTimes(1);
  await userEvent.click(
    screen.getByRole("button", { name: /tentar novamente/i }),
  );
  expect(load).toHaveBeenCalledTimes(1);
});

it("honors a server cooldown, then allows only a manual retry", () => {
  vi.useFakeTimers();
  const load = vi.fn();
  renderWithProviders(
    <LoadMoreFooter
      failed
      isLoading={false}
      retryAt={Date.now() + 2000}
      onLoadMore={load}
    />,
  );
  const retry = screen.getByRole("button", { name: /tentar novamente/i });
  expect(retry).toBeDisabled();
  act(() => vi.advanceTimersByTime(2000));
  expect(retry).toBeEnabled();
  expect(load).not.toHaveBeenCalled();
});

it("ignores a queued observation after unmount and clears a pending retry timer", () => {
  let notify!: () => void;
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      constructor(callback: (items: { isIntersecting: boolean }[]) => void) {
        notify = () => callback([{ isIntersecting: true }]);
      }
      observe() {}
      disconnect() {}
    },
  );
  const load = vi.fn();
  const view = renderWithProviders(
    <LoadMoreFooter isLoading={false} failed={false} onLoadMore={load} />,
  );
  view.unmount();
  notify();
  expect(load).not.toHaveBeenCalled();
  vi.useFakeTimers();
  const pending = renderWithProviders(
    <LoadMoreFooter
      isLoading={false}
      failed
      retryAt={Date.now() + 10000}
      onLoadMore={load}
    />,
  );
  const timers = vi.getTimerCount();
  expect(timers).toBeGreaterThan(0);
  pending.unmount();
  expect(vi.getTimerCount()).toBeLessThan(timers);
});
