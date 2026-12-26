import { beforeEach, describe, expect, it, vi } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "@/test/render";

const repositories = vi.hoisted(() => ({
  pipeline: { setStalledDays: vi.fn() },
}));
vi.mock("@/core/di/repositories", () => ({ repositories }));

const { StalledDealsModal } = await import("./StalledDealsModal");
const { setStalledDays } = repositories.pipeline;

const onClose = vi.fn();
const render = (stalledDays: number | null) =>
  renderWithProviders(
    <StalledDealsModal
      isOpen
      onClose={onClose}
      pipeline={{
        id: "p1",
        groupId: "g1",
        name: "Inbound",
        position: 0,
        stalledDays,
      }}
    />,
  );
const field = () => screen.findByLabelText("Dias na mesma etapa");
const save = () => screen.getByRole("button", { name: "Salvar" });

beforeEach(() => {
  vi.resetAllMocks();
  setStalledDays.mockResolvedValue({});
});

describe("StalledDealsModal", () => {
  it("saves the days typed, digits only, and closes", async () => {
    render(null);
    await userEvent.type(await field(), "1a5");
    await userEvent.click(save());
    await waitFor(() => expect(setStalledDays).toHaveBeenCalledWith("p1", 15));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
  });

  it("turns the warning off with an empty field", async () => {
    render(7);
    expect(await field()).toHaveValue("7");
    await userEvent.clear(await field());
    await userEvent.click(save());
    await waitFor(() =>
      expect(setStalledDays).toHaveBeenCalledWith("p1", null),
    );
  });

  it("refuses days out of range", async () => {
    render(null);
    await userEvent.type(await field(), "366");
    expect(await screen.findByText("Use de 1 a 365 dias.")).toBeInTheDocument();
    expect(save()).toBeDisabled();
    await userEvent.clear(await field());
    await userEvent.type(await field(), "0");
    expect(save()).toBeDisabled();
  });

  it("stays open when the save fails", async () => {
    setStalledDays.mockRejectedValue(new Error("down"));
    render(null);
    await userEvent.type(await field(), "5");
    await userEvent.click(save());
    await waitFor(() => expect(setStalledDays).toHaveBeenCalled());
    expect(onClose).not.toHaveBeenCalled();
  });
});
