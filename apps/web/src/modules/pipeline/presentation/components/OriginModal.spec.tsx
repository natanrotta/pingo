import { beforeEach, describe, expect, it, vi } from "vitest";
import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "@/test/render";

const repositories = vi.hoisted(() => ({
  pipeline: { createPipeline: vi.fn(), updatePipeline: vi.fn() },
}));
vi.mock("@/core/di/repositories", () => ({ repositories }));

const { OriginModal } = await import("./OriginModal");
const { pipeline } = repositories;

const groups = [
  { id: "g1", name: "Geral", color: "gray" as const, emoji: "🚀", isDefault: true, position: 0 },
  { id: "g2", name: "Marketing", color: "pink" as const, emoji: "📣", isDefault: false, position: 1 },
];

beforeEach(() => {
  vi.resetAllMocks();
  pipeline.createPipeline.mockResolvedValue({
    pipeline: { id: "p9", groupId: "g2", name: "Eventos", position: 0 },
    group: groups[1],
    stages: [],
  });
});

describe("OriginModal", () => {
  it("creates an origin in the group of its '+', and says where", async () => {
    const onClose = vi.fn();
    const onCreated = vi.fn();
    renderWithProviders(
      <OriginModal isOpen onClose={onClose} groups={groups} initialGroupId="g2" onCreated={onCreated} />,
    );
    const dialog = await screen.findByRole("dialog", { name: "Nova origem" });
    expect(within(dialog).getByLabelText("Grupo")).toHaveValue("g2");
    await userEvent.type(within(dialog).getByLabelText("Nome"), "Eventos");
    await userEvent.click(within(dialog).getByRole("button", { name: "Criar em Marketing" }));

    expect(pipeline.createPipeline).toHaveBeenCalledWith({ name: "Eventos", groupId: "g2" });
    expect(onClose).toHaveBeenCalled();
    expect(onCreated).toHaveBeenCalledWith("p9");
  });

  it("renames an origin and moves it to another group", async () => {
    pipeline.updatePipeline.mockResolvedValue({ id: "p1", groupId: "g1", name: "Site", position: 0 });
    const onClose = vi.fn();
    renderWithProviders(
      <OriginModal
        isOpen
        onClose={onClose}
        groups={groups}
        origin={{ id: "p1", groupId: "g2", name: "Inbound", position: 0, stalledDays: null }}
      />,
    );
    const dialog = await screen.findByRole("dialog", { name: "Editar origem" });
    const name = within(dialog).getByLabelText("Nome");
    await userEvent.clear(name);
    await userEvent.type(name, "Site");
    await userEvent.selectOptions(within(dialog).getByLabelText("Grupo"), "g1");
    await userEvent.click(within(dialog).getByRole("button", { name: "Salvar" }));

    expect(pipeline.updatePipeline).toHaveBeenCalledWith("p1", { name: "Site", groupId: "g1" });
    expect(onClose).toHaveBeenCalled();
  });
});
