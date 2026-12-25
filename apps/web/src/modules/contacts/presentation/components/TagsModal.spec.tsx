import { beforeEach, describe, expect, it, vi } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { AppError } from "@/core/errors/AppError";
import { makeTag } from "@/test/factories";
import { renderWithProviders } from "@/test/render";

const repositories = vi.hoisted(() => ({
  tags: { list: vi.fn(), create: vi.fn(), update: vi.fn(), delete: vi.fn() },
  contacts: { list: vi.fn() },
}));
vi.mock("@/core/di/repositories", () => ({ repositories }));

const { TagsModal } = await import("./TagsModal");
const { tags } = repositories;

const VIP = makeTag({
  id: "t1",
  label: "VIP",
  color: "pink",
  contactCount: 10,
});
const LEAD = makeTag({
  id: "t2",
  label: "Leads",
  color: "blue",
  contactCount: 0,
});

const render = () =>
  renderWithProviders(
    <TagsModal isOpen onClose={vi.fn()} tags={[VIP, LEAD]} isLoading={false} />,
  );

beforeEach(() => {
  vi.resetAllMocks();
  tags.create.mockResolvedValue(makeTag({ id: "t3" }));
  tags.update.mockResolvedValue(VIP);
  tags.delete.mockResolvedValue(undefined);
});

describe("TagsModal", () => {
  it("lists the tags with their counts and finds one by name", async () => {
    render();
    const list = await screen.findByRole("list", { name: "Etiquetas" });
    expect(within(list).getAllByRole("listitem")).toHaveLength(2);
    expect(within(list).getByText("10 contatos")).toBeInTheDocument();

    await userEvent.type(screen.getByLabelText("Buscar etiquetas"), "lea");
    expect(within(list).getAllByRole("listitem")).toHaveLength(1);
    expect(within(list).getByText("Leads")).toBeInTheDocument();
  });

  it("opens as a modal titled Etiquetas", async () => {
    render();
    const dialog = await screen.findByRole("dialog", { name: "Etiquetas" });
    expect(dialog).toHaveAccessibleDescription(
      "Filtram contatos e montam o público das campanhas.",
    );
  });

  it("creates a tag with the color picked, in the band at the bottom", async () => {
    render();
    const band = await screen.findByRole("form", { name: "Nova etiqueta" });
    await userEvent.type(within(band).getByLabelText("Nome"), "Clientes");
    await userEvent.click(within(band).getByRole("button", { name: "Verde" }));
    expect(within(band).getByRole("button", { name: "Verde" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await userEvent.click(within(band).getByRole("button", { name: "Criar" }));

    await waitFor(() =>
      expect(tags.create).toHaveBeenCalledWith({
        label: "Clientes",
        color: "green",
      }),
    );
    await waitFor(() =>
      expect(within(band).getByLabelText("Nome")).toHaveValue(""),
    );
  });

  it("offers the expanded tag palette and saves a new shade", async () => {
    render();
    const band = within(
      await screen.findByRole("form", { name: "Nova etiqueta" }),
    );
    const palette = band.getByRole("group", { name: "Cor da etiqueta" });
    expect(within(palette).getAllByRole("button")).toHaveLength(16);
    await userEvent.type(band.getByLabelText("Nome"), "Feira");
    await userEvent.click(band.getByRole("button", { name: "Violeta" }));
    await userEvent.click(band.getByRole("button", { name: "Criar" }));
    await waitFor(() =>
      expect(tags.create).toHaveBeenCalledWith({
        label: "Feira",
        color: "violet",
      }),
    );
  });

  it("says a taken label beside the field", async () => {
    tags.create.mockRejectedValue(
      new AppError("Taken", "TAG_LABEL_TAKEN", 409),
    );
    render();
    const band = await screen.findByRole("form", { name: "Nova etiqueta" });
    await userEvent.type(within(band).getByLabelText("Nome"), "vip");
    await userEvent.click(within(band).getByRole("button", { name: "Criar" }));

    expect(
      await screen.findByText("Já existe uma etiqueta com este nome"),
    ).toBeInTheDocument();
  });

  it("renames a tag in place", async () => {
    render();
    await userEvent.click(
      await screen.findByRole("button", { name: "Renomear VIP" }),
    );
    const field = screen.getByLabelText("Nome da etiqueta");
    await userEvent.clear(field);
    await userEvent.type(field, "Clientes VIP{Enter}");

    await waitFor(() =>
      expect(tags.update).toHaveBeenCalledWith("t1", { label: "Clientes VIP" }),
    );
  });

  it("changes the color from the palette of the swatch", async () => {
    render();
    const band = await screen.findByRole("form", { name: "Nova etiqueta" });
    await userEvent.click(
      await screen.findByRole("button", { name: "Mudar a cor de VIP" }),
    );
    // The band at the bottom has its own palette: the row's is the other one.
    const sky = (
      await screen.findAllByRole("button", { name: "Celeste" })
    ).find((button) => !band.contains(button));
    await userEvent.click(sky!);

    await waitFor(() =>
      expect(tags.update).toHaveBeenCalledWith("t1", { color: "sky" }),
    );
  });

  it("asks in the row before deleting, saying how many contacts lose it", async () => {
    render();
    await userEvent.click(
      await screen.findByRole("button", { name: "Excluir VIP" }),
    );
    const question = screen.getByRole("group", {
      name: "Excluir a etiqueta VIP?",
    });
    expect(
      within(question).getByText("Sai de 10 contatos."),
    ).toBeInTheDocument();
    expect(tags.delete).not.toHaveBeenCalled();

    await userEvent.click(
      within(question).getByRole("button", { name: "Excluir" }),
    );
    await waitFor(() => expect(tags.delete).toHaveBeenCalledWith("t1"));
  });

  it("says when no contact has the tag", async () => {
    render();
    await userEvent.click(
      await screen.findByRole("button", { name: "Excluir Leads" }),
    );
    expect(
      screen.getByText("Nenhum contato tem esta etiqueta."),
    ).toBeInTheDocument();
  });
});
