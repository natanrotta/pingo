import { beforeEach, describe, expect, it, vi } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type {
  DealCard,
  PipelineDetail,
} from "@/modules/pipeline/domain/entities/Pipeline";
import { makeTag } from "@/test/factories";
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
  contacts: { get: vi.fn(), list: vi.fn() },
}));
vi.mock("@/core/di/repositories", () => ({ repositories }));

const { DealsBoard } = await import("./DealsBoard");
const { pipeline, tags } = repositories;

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
  contact: { id: "c1", name: "Ana Souza", email: "ana@exemplo.com", phone: null },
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

  it("opens the deal beside the board, with the contact's tags and its status", async () => {
    render();
    await userEvent.click(within(await card()).getByRole("button", { name: "Ana Souza" }));
    const drawer = await waitFor(() => {
      const element = document.querySelector<HTMLElement>('[data-cy="pipeline-deal-drawer"]');
      if (!element) throw new Error("no drawer");
      return element;
    });
    expect(within(drawer).getByText("VIP")).toBeInTheDocument();
    expect(within(drawer).getByText("ana@exemplo.com")).toBeInTheDocument();
    expect(within(drawer).getByText("Base")).toBeInTheDocument();
    expect(within(drawer).getByText(/Há 8 dias nesta etapa/)).toBeInTheDocument();

    await userEvent.click(within(drawer).getByRole("radio", { name: "Ganho" }));
    const dialog = await screen.findByRole("dialog", { name: "Marcar como ganho" });
    await userEvent.click(within(dialog).getByRole("button", { name: "Marcar como ganho" }));
    await waitFor(() => expect(pipeline.updateDealStatus).toHaveBeenCalledWith("d1", { status: "WON" }));
  });

  it("sends two quick tag changes one after the other, the second from the first", async () => {
    const answers: Array<(card: DealCard) => void> = [];
    pipeline.setDealTags.mockImplementation(
      () => new Promise<DealCard>((resolve) => answers.push(resolve)),
    );
    render();
    await userEvent.click(within(await card()).getByRole("button", { name: "Ana Souza" }));
    await userEvent.click(await screen.findByRole("button", { name: "Tags do negócio" }));
    const list = await screen.findByRole("listbox", { name: "Tags do negócio" });
    await userEvent.click(within(list).getByRole("option", { name: "VIP" }));
    await userEvent.click(within(list).getByRole("option", { name: "Quente" }));

    await waitFor(() => expect(pipeline.setDealTags).toHaveBeenCalledTimes(1));
    expect(pipeline.setDealTags).toHaveBeenLastCalledWith("d1", ["t2", "t1"]);
    answers[0]!({ ...ana, dealTags: [ana.dealTags[0]!, { id: VIP.id, label: VIP.label, color: VIP.color }] });
    await waitFor(() => expect(pipeline.setDealTags).toHaveBeenCalledTimes(2));
    expect(pipeline.setDealTags).toHaveBeenLastCalledWith("d1", ["t1"]);
  });

  it("moves an open deal to the top of another stage from the drawer", async () => {
    pipeline.moveDeal.mockResolvedValue({ ...ana, stageId: "s1" });
    render();
    await userEvent.click(within(await card()).getByRole("button", { name: "Ana Souza" }));
    const select = await screen.findByRole("combobox", { name: "Etapa" });
    expect(within(select).queryByRole("option", { name: "Concluído" })).not.toBeInTheDocument();
    await userEvent.selectOptions(select, "s1");
    await waitFor(() => expect(pipeline.moveDeal).toHaveBeenCalledWith("d1", { stageId: "s1" }));
  });

  it("saves the value of the deal as its field is left, only when it changed", async () => {
    pipeline.updateDeal.mockResolvedValue({ ...ana, valueCents: 990 });
    render();
    await userEvent.click(within(await card()).getByRole("button", { name: "Ana Souza" }));
    const value = await screen.findByRole("textbox", { name: "Valor" });
    await userEvent.click(value);
    await userEvent.tab();
    expect(pipeline.updateDeal).not.toHaveBeenCalled();
    await userEvent.type(value, "990");
    await userEvent.tab();
    await waitFor(() => expect(pipeline.updateDeal).toHaveBeenCalledWith("d1", { valueCents: 990 }));
  });
});
