import { beforeEach, describe, expect, it, vi } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type {
  DealCard,
  PipelineDetail,
} from "@/modules/pipeline/domain/entities/Pipeline";
import { makeContact, makeTag } from "@/test/factories";
import { renderWithProviders } from "@/test/render";

const repositories = vi.hoisted(() => ({
  pipeline: {
    getBoard: vi.fn(),
    listDeals: vi.fn(),
    getDeal: vi.fn(),
    updateDealStatus: vi.fn(),
    setDealTags: vi.fn(),
    updateDeal: vi.fn(),
    moveDeal: vi.fn(),
    deleteDeal: vi.fn(),
    listLostReasons: vi.fn(),
  },
  tags: { list: vi.fn(), page: vi.fn() },
  contacts: { get: vi.fn(), list: vi.fn(), update: vi.fn() },
}));
vi.mock("@/core/di/repositories", () => ({ repositories }));

const { DealsBoard } = await import("./DealsBoard");
const { pipeline, tags, contacts } = repositories;

const DAY = 86_400_000;
const VIP = makeTag({ id: "t1", label: "VIP" });
const QUENTE = makeTag({ id: "t2", label: "Quente", color: "red" });

const detail: PipelineDetail = {
  pipeline: { id: "p1", groupId: "g1", name: "Inbound", position: 0 },
  group: { id: "g1", name: "Geral", color: "gray", emoji: "🚀", isDefault: true, position: 0 },
  stages: [
    { id: "s0", pipelineId: "p1", name: "Base", color: "gray", kind: "ENTRY", position: 0, dealCount: 1 },
    { id: "s1", pipelineId: "p1", name: "Proposta", color: "blue", kind: "CUSTOM", position: 1, dealCount: 0 },
    { id: "s2", pipelineId: "p1", name: "Concluído", color: "green", kind: "EXIT", position: 2, dealCount: 0 },
  ],
};

const ana: DealCard = {
  id: "d1",
  pipelineId: "p1",
  stageId: "s0",
  status: "OPEN",
  stageEnteredAt: new Date(Date.now() - 8 * DAY).toISOString(),
  lostReason: null,
  closedAt: null,
  valueCents: null,
  description: null,
  contact: {
    id: "c1",
    name: "Ana Souza",
    email: "ana@exemplo.com",
    phone: null,
    avatarRef: "avatar-07",
  },
  contactTags: [{ id: VIP.id, label: VIP.label, color: VIP.color }],
  dealTags: [{ id: QUENTE.id, label: QUENTE.label, color: QUENTE.color }],
  createdAt: new Date().toISOString(),
};

const onCreate = vi.fn();

const render = (path = "/pipeline/p1") =>
  renderWithProviders(<DealsBoard detail={detail} onCreate={onCreate} />, {
    initialEntries: [path],
  });

const card = () => screen.findByRole("article", { name: "Ana Souza" });

const pickFromMenu = async (item: string) => {
  await userEvent.click(within(await card()).getByRole("button", { name: "Ações de Ana Souza" }));
  await userEvent.click(await screen.findByRole("menuitem", { name: item }));
};

beforeEach(() => {
  vi.resetAllMocks();
  tags.list.mockResolvedValue([VIP, QUENTE]);
  pipeline.getBoard.mockResolvedValue({
    stages: [{ stageId: "s0", count: 1 }, { stageId: "s1", count: 0 }, { stageId: "s2", count: 0 }],
    total: 1,
    open: 1,
    won: 0,
    lost: 0,
  });
  pipeline.listDeals.mockImplementation((_id: string, input: { stageId: string }) =>
    Promise.resolve({ deals: input.stageId === "s0" ? [ana] : [], nextCursor: null }),
  );
  pipeline.getDeal.mockResolvedValue(ana);
  contacts.get.mockResolvedValue(makeContact({ tags: [VIP] }));
  contacts.update.mockResolvedValue(makeContact({ name: "Ana Lima", tags: [VIP] }));
  tags.page.mockResolvedValue({ tags: [VIP, QUENTE], nextCursor: null });
  pipeline.listLostReasons.mockResolvedValue({
    reasons: [
      { id: "r1", label: "Preço" },
      { id: "r2", label: "Sem retorno" },
    ],
    nextCursor: null,
  });
  pipeline.updateDealStatus.mockImplementation((_id: string, input: { status: DealCard["status"] }) =>
    Promise.resolve({ ...ana, status: input.status, stageId: "s2" }),
  );
  pipeline.deleteDeal.mockResolvedValue(undefined);
});

describe("DealsBoard", () => {
  it("shows each column with its count and its cards, and no \"+\" in Concluído", async () => {
    render();
    const deal = await card();
    expect(within(deal).getByText("ana@exemplo.com")).toBeInTheDocument();
    expect(within(deal).getByText("VIP")).toBeInTheDocument();
    expect(within(deal).getByText("Quente")).toBeInTheDocument();
    expect(within(deal).getByText("8d")).toBeInTheDocument();
    // The contact's illustration, not its initials.
    expect(
      deal.querySelector('[data-cy="contact-avatar-illustration"] img'),
    ).toHaveAttribute("src", expect.stringContaining("avatar-07"));
    // Base is the fixed entry and Concluído the fixed exit; every column
    // says how many deals it holds, zero included.
    expect(screen.getByTitle("Etapa de entrada, fixa")).toHaveTextContent("Entrada");
    expect(screen.getByTitle("Etapa de saída, fixa")).toHaveTextContent("Saída");
    const counts = Array.from(document.querySelectorAll('[data-cy="pipeline-stage-count"]'));
    expect(counts.map((count) => count.textContent)).toEqual([
      "11 negócio",
      "0Nenhum negócio",
      "0Nenhum negócio",
    ]);
    expect(screen.getByRole("button", { name: "Adicionar negócio em Base" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Adicionar negócio em Proposta" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Adicionar negócio em Concluído" })).not.toBeInTheDocument();
    // Every column but Concluído ends with "Adicionar negócio", which asks the
    // page for a deal in that stage.
    const adds = screen.getAllByRole("button", { name: "Adicionar negócio" });
    expect(adds).toHaveLength(2);
    await userEvent.click(adds[1]!);
    expect(onCreate).toHaveBeenCalledWith("s1");
    expect(pipeline.listDeals).toHaveBeenCalledWith(
      "p1",
      expect.objectContaining({ stageId: "s0", sort: "manual", limit: 30 }),
      expect.anything(),
    );
  });

  it("says when a column cannot be read, and reads it again on demand", async () => {
    pipeline.listDeals.mockImplementation((_id: string, input: { stageId: string }) =>
      input.stageId === "s1"
        ? Promise.reject(new Error("offline"))
        : Promise.resolve({ deals: input.stageId === "s0" ? [ana] : [], nextCursor: null }),
    );
    render();
    const proposal = await screen.findByRole("region", { name: "Proposta" });
    const alert = await within(proposal).findByRole("alert");
    expect(alert).toHaveTextContent("Não foi possível carregar esta etapa.");

    pipeline.listDeals.mockResolvedValue({ deals: [], nextCursor: null });
    await userEvent.click(within(alert).getByRole("button", { name: "Tentar de novo" }));
    expect(await within(proposal).findByText("Nenhum negócio nesta etapa.")).toBeInTheDocument();
  });

  it("asks every column and the counts for the status in the address", async () => {
    render("/pipeline/p1?status=WON&sort=longestInStage");
    await waitFor(() =>
      expect(pipeline.getBoard).toHaveBeenCalledWith("p1", { statuses: ["WON"] }, expect.anything()),
    );
    expect(pipeline.listDeals).toHaveBeenCalledWith(
      "p1",
      expect.objectContaining({ statuses: ["WON"], sort: "longestInStage" }),
      expect.anything(),
    );
  });

  it("marks a deal lost with a reason of the account picked from its list", async () => {
    render();
    await pickFromMenu("Marcar como perdido");
    const dialog = await screen.findByRole("dialog", { name: "Marcar como perdido" });
    await userEvent.click(within(dialog).getByRole("button", { name: "Motivo da perda" }));
    await userEvent.click(await within(dialog).findByRole("option", { name: "Preço" }));
    expect(pipeline.listLostReasons).toHaveBeenCalledWith(
      expect.objectContaining({ limit: 20 }),
      expect.anything(),
    );
    await userEvent.click(within(dialog).getByRole("button", { name: "Marcar como perdido" }));
    await waitFor(() =>
      expect(pipeline.updateDealStatus).toHaveBeenCalledWith("d1", { status: "LOST", lostReasonId: "r1" }),
    );
    await waitFor(() =>
      expect(screen.queryByRole("dialog", { name: "Marcar como perdido" })).not.toBeInTheDocument(),
    );
  });

  it("removes a deal after confirming", async () => {
    render();
    await pickFromMenu("Remover da pipeline");
    const dialog = await screen.findByRole("alertdialog", { name: "Remover Ana Souza da pipeline?" });
    await userEvent.click(within(dialog).getByRole("button", { name: "Remover" }));
    await waitFor(() => expect(pipeline.deleteDeal).toHaveBeenCalledWith("d1"));
    await waitFor(() =>
      expect(screen.queryByRole("alertdialog", { name: "Remover Ana Souza da pipeline?" })).not.toBeInTheDocument(),
    );
  });

  const openModal = async () => {
    await userEvent.click(within(await card()).getByRole("button", { name: "Ana Souza" }));
    const dialog = await screen.findByRole("dialog", { name: "Editar negócio" });
    await waitFor(() => {
      if (!dialog.querySelector('[data-cy="pipeline-deal-modal"]')) throw new Error("loading");
    });
    return dialog;
  };

  it("opens the deal in a modal and confirms a won status on saving", async () => {
    render();
    const dialog = await openModal();
    expect(within(dialog).getByRole("tab", { name: "Negócio" })).toHaveAttribute("aria-selected", "true");
    expect(within(dialog).getByText(/Há 8 dias nesta etapa/)).toBeInTheDocument();
    const save = within(dialog).getByRole("button", { name: "Salvar" });
    expect(save).toBeDisabled();

    await userEvent.selectOptions(within(dialog).getByRole("combobox", { name: "Status" }), "WON");
    expect(within(dialog).getByRole("combobox", { name: "Etapa" })).toBeDisabled();
    await userEvent.click(save);
    const confirm = await screen.findByRole("dialog", { name: "Marcar como ganho" });
    await userEvent.click(within(confirm).getByRole("button", { name: "Marcar como ganho" }));
    await waitFor(() => expect(pipeline.updateDealStatus).toHaveBeenCalledWith("d1", { status: "WON" }));
    await waitFor(() =>
      expect(screen.queryByRole("dialog", { name: "Editar negócio" })).not.toBeInTheDocument(),
    );
  });

  it("sends the deal's tags once, as chosen, on saving", async () => {
    pipeline.setDealTags.mockResolvedValue({ ...ana, dealTags: [] });
    render();
    const dialog = await openModal();
    await userEvent.click(within(dialog).getByRole("button", { name: "Tags do negócio" }));
    const list = await screen.findByRole("listbox", { name: "Tags do negócio" });
    await userEvent.click(within(list).getByRole("option", { name: /VIP/ }));
    await userEvent.click(within(list).getByRole("option", { name: /Quente/ }));
    expect(pipeline.setDealTags).not.toHaveBeenCalled();

    await userEvent.click(within(dialog).getByRole("button", { name: "Salvar" }));
    await waitFor(() => expect(pipeline.setDealTags).toHaveBeenCalledTimes(1));
    expect(pipeline.setDealTags).toHaveBeenCalledWith("d1", ["t1"]);
  });

  it("moves an open deal to the top of another stage on saving", async () => {
    pipeline.moveDeal.mockResolvedValue({ ...ana, stageId: "s1" });
    render();
    const dialog = await openModal();
    const select = within(dialog).getByRole("combobox", { name: "Etapa" });
    expect(within(select).queryByRole("option", { name: "Concluído" })).not.toBeInTheDocument();
    await userEvent.selectOptions(select, "s1");
    await userEvent.click(within(dialog).getByRole("button", { name: "Salvar" }));
    await waitFor(() => expect(pipeline.moveDeal).toHaveBeenCalledWith("d1", { stageId: "s1" }));
  });

  it("saves only the value that changed", async () => {
    pipeline.updateDeal.mockResolvedValue({ ...ana, valueCents: 990 });
    render();
    const dialog = await openModal();
    await userEvent.type(within(dialog).getByRole("textbox", { name: "Valor" }), "990");
    await userEvent.click(within(dialog).getByRole("button", { name: "Salvar" }));
    await waitFor(() => expect(pipeline.updateDeal).toHaveBeenCalledWith("d1", { valueCents: 990 }));
    expect(pipeline.setDealTags).not.toHaveBeenCalled();
    expect(pipeline.moveDeal).not.toHaveBeenCalled();
  });

  it("edits the contact in its tab and saves it with the deal", async () => {
    render();
    const dialog = await openModal();
    await userEvent.click(within(dialog).getByRole("tab", { name: "Contato" }));
    const name = await within(dialog).findByRole("textbox", { name: /Nome/ });
    expect(name).toHaveValue("Ana Souza");
    expect(within(dialog).getByText("VIP")).toBeInTheDocument();
    await userEvent.clear(name);
    await userEvent.type(name, "Ana Lima");
    await userEvent.click(within(dialog).getByRole("tab", { name: "Negócio" }));
    await userEvent.type(within(dialog).getByRole("textbox", { name: "Valor" }), "990");
    pipeline.updateDeal.mockResolvedValue({ ...ana, valueCents: 990 });
    await userEvent.click(within(dialog).getByRole("button", { name: "Salvar" }));
    await waitFor(() => expect(contacts.update).toHaveBeenCalledWith("c1", { name: "Ana Lima" }));
    await waitFor(() => expect(pipeline.updateDeal).toHaveBeenCalledWith("d1", { valueCents: 990 }));
  });

  it("goes back to the contact tab when the contact is not valid, saving nothing", async () => {
    render();
    const dialog = await openModal();
    await userEvent.click(within(dialog).getByRole("tab", { name: "Contato" }));
    await userEvent.clear(await within(dialog).findByRole("textbox", { name: /Nome/ }));
    await userEvent.click(within(dialog).getByRole("tab", { name: "Negócio" }));
    await userEvent.click(within(dialog).getByRole("button", { name: "Salvar" }));
    expect(await within(dialog).findByText("Informe o nome")).toBeInTheDocument();
    expect(within(dialog).getByRole("tab", { name: /Contato/ })).toHaveAttribute("aria-selected", "true");
    expect(contacts.update).not.toHaveBeenCalled();
  });
});
