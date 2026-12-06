import { beforeEach, describe, expect, it, vi } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { AppError } from "@/core/errors/AppError";
import { makeTag } from "@/test/factories";
import { renderWithProviders } from "@/test/render";

const repositories = vi.hoisted(() => ({
  tags: { list: vi.fn(), create: vi.fn(), update: vi.fn(), delete: vi.fn() },
}));
vi.mock("@/core/di/repositories", () => ({ repositories }));

const { TagCreateModal } = await import("./TagCreateModal");
const { tags } = repositories;

const render = (initialLabel?: string) => {
  const onClose = vi.fn();
  const onCreated = vi.fn();
  renderWithProviders(
    <TagCreateModal
      isOpen
      onClose={onClose}
      initialLabel={initialLabel}
      onCreated={onCreated}
    />,
  );
  return { onClose, onCreated };
};

const create = () => screen.getByRole("button", { name: "Criar" });

beforeEach(() => {
  vi.resetAllMocks();
  tags.create.mockResolvedValue(
    makeTag({ id: "t9", label: "Urgente", color: "red" }),
  );
});

describe("TagCreateModal", () => {
  it("counts the name against its limit and creates only with a name", async () => {
    render();
    const dialog = await screen.findByRole("dialog", { name: "Nova etiqueta" });
    expect(dialog).toHaveAccessibleDescription(
      "Um nome curto e uma cor para reconhecer de relance.",
    );
    const name = within(dialog).getByLabelText("Nome");
    expect(name).toHaveAttribute("placeholder", "Ex.: Urgente");
    expect(name).toHaveAttribute("maxLength", "40");
    expect(dialog).toHaveTextContent("0/40");
    expect(create()).toBeDisabled();

    await userEvent.type(name, "   ");
    expect(create()).toBeDisabled();
    await userEvent.clear(name);
    await userEvent.type(name, "Urgente");
    expect(dialog).toHaveTextContent("7/40");
    expect(create()).toBeEnabled();
  });

  it("previews the chip with the name and the color picked", async () => {
    render();
    const dialog = await screen.findByRole("dialog");
    const preview = dialog.querySelector('[data-cy="tag-create-preview"]');
    expect(preview).toHaveTextContent("Prévia");
    expect(preview).toHaveTextContent("Etiqueta");

    await userEvent.type(screen.getByLabelText("Nome"), "Urgente");
    expect(preview).toHaveTextContent("Urgente");
    await userEvent.click(screen.getByRole("button", { name: "Vermelho" }));
    expect(screen.getByRole("button", { name: "Vermelho" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });

  it("creates the tag from Enter, closes and hands it back", async () => {
    const { onClose, onCreated } = render("Urgente");
    const name = await screen.findByLabelText("Nome");
    expect(name).toHaveValue("Urgente");
    await userEvent.click(screen.getByRole("button", { name: "Vermelho" }));
    await userEvent.type(name, "{Enter}");

    await waitFor(() =>
      expect(tags.create).toHaveBeenCalledWith({
        label: "Urgente",
        color: "red",
      }),
    );
    await waitFor(() =>
      expect(onCreated).toHaveBeenCalledWith(
        expect.objectContaining({ id: "t9" }),
      ),
    );
    expect(onClose).toHaveBeenCalled();
  });

  it("says a taken name beside the field", async () => {
    tags.create.mockRejectedValue(
      new AppError("Taken", "TAG_LABEL_TAKEN", 409),
    );
    const { onClose } = render("vip");
    await userEvent.click(await screen.findByRole("button", { name: "Criar" }));

    expect(
      await screen.findByText("Já existe uma etiqueta com este nome"),
    ).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
  });
});
