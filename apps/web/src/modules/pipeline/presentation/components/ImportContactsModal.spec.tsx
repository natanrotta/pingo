import { beforeEach, describe, expect, it, vi } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { PipelineDetail } from "@/modules/pipeline/domain/entities/Pipeline";
import { makeContact } from "@/test/factories";
import { renderWithProviders } from "@/test/render";

const repositories = vi.hoisted(() => ({
  pipeline: { importDeals: vi.fn() },
  contacts: { list: vi.fn() },
}));
vi.mock("@/core/di/repositories", () => ({ repositories }));

const { ImportContactsModal } = await import("./ImportContactsModal");
const { pipeline, contacts } = repositories;

const detail: PipelineDetail = {
  pipeline: { id: "p1", groupId: "g1", name: "Inbound", position: 0, stalledDays: null },
  group: { id: "g1", name: "Geral", color: "gray", emoji: "🚀", isDefault: true, position: 0 },
  stages: [
    { id: "s0", pipelineId: "p1", name: "Base", color: "gray", kind: "ENTRY", position: 0, dealCount: 0 },
    { id: "s1", pipelineId: "p1", name: "Proposta", color: "blue", kind: "CUSTOM", position: 1, dealCount: 0 },
    { id: "s2", pipelineId: "p1", name: "Concluído", color: "green", kind: "EXIT", position: 2, dealCount: 0 },
  ],
};

const ana = makeContact();
const bia = makeContact({ id: "c2", name: "Bia Lima", email: "bia@example.com" });

beforeEach(() => {
  vi.resetAllMocks();
  contacts.list.mockResolvedValue({ contacts: [ana, bia], nextCursor: null, total: 2 });
  pipeline.importDeals.mockResolvedValue({ created: 1 });
});

const open = async (onClose = vi.fn()) => {
  renderWithProviders(
    <ImportContactsModal isOpen onClose={onClose} detail={detail} tags={[]} />,
  );
  return screen.findByRole("dialog", { name: "Adicionar contatos a Inbound" });
};

describe("ImportContactsModal", () => {
  it("imports the contacts checked into the stage picked, never Concluído", async () => {
    const onClose = vi.fn();
    const dialog = await open(onClose);
    expect(within(dialog).queryByRole("radio", { name: /Concluído/ })).not.toBeInTheDocument();
    expect(within(dialog).getByRole("radio", { name: /Base/ })).toBeChecked();
    expect(within(dialog).getByRole("button", { name: "Adicionar" })).toBeDisabled();
    // A contact may go in an origin it is already in: nothing marks it.
    await within(dialog).findByRole("checkbox", { name: /Bia Lima/ });
    expect(within(dialog).queryByText("Já está nesta origem")).not.toBeInTheDocument();

    await userEvent.click(within(dialog).getByRole("radio", { name: "Proposta" }));
    await userEvent.click(within(dialog).getByRole("checkbox", { name: /Ana Souza/ }));
    expect(within(dialog).getByText("1 contato selecionado")).toBeInTheDocument();
    await userEvent.click(within(dialog).getByRole("button", { name: "Adicionar 1 contato" }));

    await waitFor(() =>
      expect(pipeline.importDeals).toHaveBeenCalledWith("p1", { stageId: "s1", contactIds: ["c1"] }),
    );
    await waitFor(() => expect(onClose).toHaveBeenCalled());
  });

  it("takes every contact the search matches, on the server", async () => {
    pipeline.importDeals.mockResolvedValue({ created: 2 });
    const dialog = await open();
    await within(dialog).findByRole("checkbox", { name: /Ana Souza/ });
    await userEvent.type(within(dialog).getByRole("textbox"), "a");
    // The list, the count and the import all follow the search once it settles.
    await waitFor(() =>
      expect(contacts.list).toHaveBeenLastCalledWith(
        expect.objectContaining({ search: "a" }),
        expect.anything(),
      ),
    );
    await userEvent.click(within(dialog).getByRole("checkbox", { name: "Selecionar todos (2)" }));
    expect(within(dialog).getByRole("checkbox", { name: /Bia Lima/ })).toBeChecked();
    await waitFor(() =>
      expect(within(dialog).getByRole("button", { name: "Adicionar 2 contatos" })).toBeEnabled(),
    );
    await userEvent.click(within(dialog).getByRole("button", { name: "Adicionar 2 contatos" }));

    await waitFor(() =>
      expect(pipeline.importDeals).toHaveBeenCalledWith("p1", {
        stageId: "s0",
        filter: { search: "a" },
      }),
    );
  });
});
