import { beforeEach, describe, expect, it, vi } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { PipelineDetail } from "@/modules/pipeline/domain/entities/Pipeline";
import { makeContact } from "@/test/factories";
import { renderWithProviders } from "@/test/render";

const repositories = vi.hoisted(() => ({
  pipeline: { createDeal: vi.fn(), pipelineContacts: vi.fn() },
  contacts: { list: vi.fn() },
}));
vi.mock("@/core/di/repositories", () => ({ repositories }));

const { DealCreateModal } = await import("./DealCreateModal");
const { pipeline, contacts } = repositories;

const detail: PipelineDetail = {
  pipeline: { id: "p1", groupId: "g1", name: "Inbound", position: 0 },
  group: { id: "g1", name: "Geral", color: "gray", emoji: "🚀", isDefault: true, position: 0 },
  stages: [
    { id: "s0", pipelineId: "p1", name: "Base", color: "gray", kind: "ENTRY", position: 0, dealCount: 0 },
    { id: "s1", pipelineId: "p1", name: "Proposta", color: "blue", kind: "CUSTOM", position: 1, dealCount: 0 },
    { id: "s2", pipelineId: "p1", name: "Concluído", color: "green", kind: "EXIT", position: 2, dealCount: 0 },
  ],
};

const ana = makeContact();

beforeEach(() => {
  vi.resetAllMocks();
  contacts.list.mockResolvedValue({ contacts: [ana], nextCursor: null, total: 1 });
  pipeline.createDeal.mockResolvedValue({});
  pipeline.pipelineContacts.mockResolvedValue([]);
});

describe("DealCreateModal", () => {
  it("asks for a contact before anything is sent", async () => {
    renderWithProviders(<DealCreateModal isOpen onClose={vi.fn()} detail={detail} tags={[]} />);
    const dialog = await screen.findByRole("dialog", { name: "Novo negócio" });
    await userEvent.click(within(dialog).getByRole("button", { name: "Criar negócio" }));
    expect(within(dialog).getByRole("alert")).toHaveTextContent("Escolha um contato.");
    expect(pipeline.createDeal).not.toHaveBeenCalled();
  });

  it("adds a contact lost in the stage of the column, with its reason", async () => {
    const onClose = vi.fn();
    renderWithProviders(
      <DealCreateModal isOpen onClose={onClose} detail={detail} initialStageId="s1" tags={[]} />,
    );
    const dialog = await screen.findByRole("dialog", { name: "Novo negócio" });
    await userEvent.click(within(dialog).getByRole("button", { name: "Contato" }));
    await userEvent.click(await within(dialog).findByRole("option", { name: /Ana Souza/ }));
    expect(contacts.list).toHaveBeenCalledWith(expect.objectContaining({ limit: 20 }), expect.anything());
    expect(within(dialog).getByText("Ana Souza")).toBeInTheDocument();
    expect(within(dialog).queryByRole("option", { name: /Concluído/ })).not.toBeInTheDocument();

    await userEvent.click(within(dialog).getByRole("radio", { name: "Perdido" }));
    await userEvent.type(within(dialog).getByLabelText("Motivo da perda"), "  Preço ");
    await userEvent.click(within(dialog).getByRole("button", { name: "Criar negócio" }));

    await waitFor(() =>
      expect(pipeline.createDeal).toHaveBeenCalledWith("p1", {
        contactId: "c1",
        stageId: "s1",
        status: "LOST",
        lostReason: "Preço",
        tagIds: [],
      }),
    );
    await waitFor(() => expect(onClose).toHaveBeenCalled());
  });
});
