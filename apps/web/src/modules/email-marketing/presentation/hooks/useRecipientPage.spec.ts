import { act, renderHook } from "@testing-library/react";
import { expect, it } from "vitest";
import { useRecipientPage } from "./useRecipientPage";

it("keeps the page on failure and ignores late results after changing filters twice", async () => {
  const { result, rerender } = renderHook(
    (key: string) => useRecipientPage(key),
    { initialProps: "a" },
  );
  await act(() => result.current.next(0));
  await act(() => result.current.next(1, async () => ({ isError: true })));
  expect(result.current.page).toBe(1);
  let finish!: () => void;
  const pending = result.current.next(
    1,
    () =>
      new Promise((resolve) => {
        finish = () => resolve({ isError: false });
      }),
  );
  rerender("b");
  rerender("a");
  await act(async () => {
    finish();
    await pending;
  });
  expect(result.current.page).toBe(0);
});

it("preserves a manual step back during a load", async () => {
  const { result } = renderHook(() => useRecipientPage("a"));
  await act(() => result.current.next(0));
  await act(async () => {
    const pending = result.current.next(1, async () => ({ isError: false }));
    result.current.previous(1);
    await pending;
  });
  expect(result.current.page).toBe(0);
});
