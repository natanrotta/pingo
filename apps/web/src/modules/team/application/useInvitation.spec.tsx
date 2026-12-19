import { StrictMode } from "react";
import { act, renderHook, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { useInvitation } from "./useInvitation";

const preview = vi.hoisted(() => vi.fn());
vi.mock("@/core/di/repositories", () => ({
  repositories: { team: { preview } },
}));

it("starts one preview per identity and disposes the previous request", async () => {
  let finish!: (value: unknown) => void;
  preview
    .mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    )
    .mockResolvedValueOnce({ name: "B", role: "USER" });
  const { result, rerender, unmount } = renderHook(
    (id: string) => useInvitation("token", id, vi.fn()),
    { initialProps: "a", wrapper: StrictMode },
  );
  await waitFor(() => expect(preview).toHaveBeenCalledTimes(1));
  const first = preview.mock.calls[0]![1] as AbortSignal;
  rerender("b");
  expect(first.aborted).toBe(true);
  await waitFor(() => expect(result.current.info?.name).toBe("B"));
  await act(async () => {
    finish({ name: "A", role: "ADMIN" });
  });
  expect(result.current.info?.name).toBe("B");
  expect(preview).toHaveBeenCalledTimes(2);
  unmount();
  expect(preview.mock.calls[1]![1].aborted).toBe(true);
});
