import { beforeEach, describe, expect, it, vi } from "vitest";
import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "@/test/render";

const repositories = vi.hoisted(() => ({ pipeline: { listLostReasons: vi.fn() } }));
vi.mock("@/core/di/repositories", () => ({ repositories }));

const { CloseDealModal } = await import("./CloseDealModal");

beforeEach(() => {
  vi.resetAllMocks();
  repositories.pipeline.listLostReasons.mockResolvedValue([]);
});

describe("CloseDealModal", () => {
  it("asks won or lost for a card dropped on Concluído", async () => {
    const onStatusChange = vi.fn();
    const onConfirm = vi.fn();
    renderWithProviders(
      <CloseDealModal
        isOpen
        onClose={vi.fn()}
        status="WON"
        name="Ana"
        isSaving={false}
        onConfirm={onConfirm}
        onStatusChange={onStatusChange}
      />,
    );
    const dialog = await screen.findByRole("dialog", { name: "Fechar negócio" });
    await userEvent.click(within(dialog).getByRole("radio", { name: "Perdido" }));
    expect(onStatusChange).toHaveBeenCalledWith("LOST");
    await userEvent.click(within(dialog).getByRole("button", { name: "Marcar como ganho" }));
    expect(onConfirm).toHaveBeenCalledWith(undefined);
  });

  it("shows no choice when the status is already decided", async () => {
    renderWithProviders(
      <CloseDealModal isOpen onClose={vi.fn()} status="LOST" name="Ana" isSaving={false} onConfirm={vi.fn()} />,
    );
    const dialog = await screen.findByRole("dialog", { name: "Marcar como perdido" });
    expect(within(dialog).queryByRole("radio")).not.toBeInTheDocument();
    expect(within(dialog).getByLabelText("Motivo da perda")).toBeInTheDocument();
  });
});
