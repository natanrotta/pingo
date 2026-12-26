import { beforeEach, expect, it, vi } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import { fakeLiveEvents } from "@/test/liveEvents";
import { renderWithProviders } from "@/test/render";
import { BulkProgress } from "./BulkProgress";

const http = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
const toast = vi.hoisted(() => ({
  showSuccess: vi.fn(),
  showWarning: vi.fn(),
}));
vi.mock("@/core/http/httpClient", () => ({ httpClient: http }));
vi.mock("@/shared/hooks/useNotify", () => ({ useNotify: () => toast }));

const job = {
  id: "job",
  kind: "deal",
  action: "move",
  total: 10,
  processed: 3,
  failed: 0,
  status: "running",
  finishedAt: null,
};
beforeEach(() => {
  vi.clearAllMocks();
  http.post.mockResolvedValue(undefined);
});
it("follows progress across retries and acknowledges the final notification once", async () => {
  const live = fakeLiveEvents();
  http.get.mockResolvedValue([job]);
  renderWithProviders(
    <live.Provider>
      <BulkProgress />
    </live.Provider>,
  );
  expect(await screen.findByRole("progressbar")).toHaveAttribute(
    "aria-valuenow",
    "30",
  );
  http.get.mockResolvedValue([{ ...job, status: "retrying", attempts: 1 }]);
  live.emit({ type: "bulk.progress" });
  expect(await screen.findByText(/Nova tentativa 1 de 3/)).toBeVisible();
  expect(toast.showSuccess).not.toHaveBeenCalled();
  http.get.mockResolvedValue([
    { ...job, processed: 10, status: "completed", finishedAt: "now" },
  ]);
  live.resync();
  await waitFor(() => expect(toast.showSuccess).toHaveBeenCalledTimes(1));
  expect(http.post).toHaveBeenCalledWith("/bulk-operations/job/seen", {});
  expect(screen.queryByRole("progressbar")).toBeNull();
});
it("shows a partial result missed while away on the next visit", async () => {
  http.get.mockResolvedValue([
    { ...job, processed: 10, failed: 2, status: "partial", finishedAt: "now" },
  ]);
  renderWithProviders(<BulkProgress />);
  await waitFor(() =>
    expect(toast.showWarning).toHaveBeenCalledWith(
      expect.stringContaining("Falha em 2 de 10"),
    ),
  );
  expect(toast.showSuccess).not.toHaveBeenCalled();
});
