import { beforeEach, describe, expect, it, vi } from "vitest";
import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { AppError } from "@/core/errors/AppError";
import { renderWithProviders } from "@/test/render";

const repositories = vi.hoisted(() => ({
  pipeline: { createGroup: vi.fn(), updateGroup: vi.fn() },
}));
vi.mock("@/core/di/repositories", () => ({ repositories }));

const { GroupModal } = await import("./GroupModal");
const { pipeline } = repositories;

const group = {
  id: "g2",
  name: "Marketing",
  color: "pink" as const,
  emoji: "📣",
  isDefault: false,
  position: 1,
};

const cy = (id: string): HTMLElement => {
  const element = document.querySelector<HTMLElement>(`[data-cy="${id}"]`);
  if (!element) throw new Error(`No [data-cy="${id}"]`);
  return element;
};
beforeEach(() => {
  vi.resetAllMocks();
  pipeline.createGroup.mockResolvedValue(group);
  pipeline.updateGroup.mockResolvedValue(group);
});

describe("GroupModal", () => {
  it("creates a group with the name, color and emoji picked, previewed", async () => {
    const onClose = vi.fn();
    renderWithProviders(<GroupModal isOpen onClose={onClose} />);
    const dialog = await screen.findByRole("dialog", { name: "Novo grupo" });
    const create = within(dialog).getByRole("button", { name: "Criar grupo" });
    expect(create).toBeDisabled();

    await userEvent.type(within(dialog).getByLabelText("Nome"), "  Marketing ");
    await userEvent.click(within(dialog).getByRole("button", { name: "Rosa" }));
    await userEvent.click(within(dialog).getByRole("button", { name: "📣" }));
    expect(within(dialog).getByRole("button", { name: "📣" })).toHaveAttribute("aria-pressed", "true");
    expect(cy("pipeline-group-preview")).toHaveTextContent("📣Marketing");

    await userEvent.click(create);
    expect(pipeline.createGroup).toHaveBeenCalledWith({ name: "Marketing", color: "pink", emoji: "📣" });
    expect(onClose).toHaveBeenCalled();
  });

  it("edits a group from its data, and says a taken name beside the field", async () => {
    pipeline.updateGroup.mockRejectedValue(new AppError("Taken", "PIPELINE_GROUP_NAME_TAKEN", 409));
    const onClose = vi.fn();
    renderWithProviders(<GroupModal isOpen onClose={onClose} group={group} />);
    const dialog = await screen.findByRole("dialog", { name: "Editar grupo" });
    const name = within(dialog).getByLabelText("Nome");
    expect(name).toHaveValue("Marketing");
    await userEvent.clear(name);
    await userEvent.type(name, "Vendas");
    await userEvent.click(within(dialog).getByRole("button", { name: "Salvar" }));

    expect(pipeline.updateGroup).toHaveBeenCalledWith("g2", { name: "Vendas", color: "pink", emoji: "📣" });
    expect(await within(dialog).findByText("Já existe um grupo com esse nome.")).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
  });
});
