import { beforeEach, describe, expect, it, vi } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type {
  DealCard,
  PipelineDetail,
} from "@/modules/pipeline/domain/entities/Pipeline";
import {
  makeAgent,
  makeAiActionDetail,
  makeContact,
  makeTag,
} from "@/test/factories";
import { renderWithProviders } from "@/test/render";

const repositories = vi.hoisted(() => ({
  pipeline: {
    bulkDeals: vi.fn(),
    getBoard: vi.fn(),
    listDeals: vi.fn(),
    getDeal: vi.fn(),
    updateDealStatus: vi.fn(),
    setDealTags: vi.fn(),
    updateDeal: vi.fn(),
    moveDeal: vi.fn(),
    deleteDeal: vi.fn(),
    listLostReasons: vi.fn(),
    setDealAssignee: vi.fn(),
    getDealHistory: vi.fn(),
    addDealNote: vi.fn(),
  },
  agents: { list: vi.fn() },
  aiActions: { getById: vi.fn() },
  tags: { list: vi.fn(), page: vi.fn() },
  contacts: { get: vi.fn(), list: vi.fn(), update: vi.fn() },
}));
vi.mock("@/core/di/repositories", () => ({ repositories }));

const { DealsBoard } = await import("./DealsBoard");
const { pipeline, tags, contacts, agents, aiActions } = repositories;

const DAY = 86_400_000;
const VIP = makeTag({ id: "t1", label: "VIP" });
const QUENTE = makeTag({ id: "t2", label: "Quente", color: "red" });
const AGENT_ID = "3f2b8c1e-5a4d-4e6f-9a7b-1c2d3e4f5a6b";
const SDR = makeAgent({ id: AGENT_ID, name: "SDR Bot", color: 2 });
const SDR_ASSIGNEE = {
  type: "agent",
  id: AGENT_ID,
  name: "SDR Bot",
  color: 2,
} as const;

const detail: PipelineDetail = {
  pipeline: {
    id: "p1",
    groupId: "g1",
    name: "Inbound",
    position: 0,
    stalledDays: null,
  },
  group: {
    id: "g1",
    name: "Geral",
    color: "gray",
    emoji: "🚀",
    isDefault: true,
    position: 0,
  },
  stages: [
    {
      id: "s0",
      pipelineId: "p1",
      name: "Base",
      color: "gray",
      kind: "ENTRY",
      position: 0,
      dealCount: 1,
    },
    {
      id: "s1",
      pipelineId: "p1",
      name: "Proposta",
      color: "blue",
      kind: "CUSTOM",
      position: 1,
      dealCount: 0,
    },
    {
      id: "s2",
      pipelineId: "p1",
      name: "Concluído",
      color: "green",
      kind: "EXIT",
      position: 2,
      dealCount: 0,
    },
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
  contact: {
    id: "c1",
    name: "Ana Souza",
    email: "ana@exemplo.com",
    phone: null,
    avatarRef: "avatar-07",
  },
  contactTags: [{ id: VIP.id, label: VIP.label, color: VIP.color }],
  dealTags: [{ id: QUENTE.id, label: QUENTE.label, color: QUENTE.color }],
  assignee: null,
  createdAt: new Date().toISOString(),
};

const onCreate = vi.fn();
const onEditStages = vi.fn();
const onOpenWebhooks = vi.fn();

const render = (path = "/pipeline/p1") =>
  renderWithProviders(
    <DealsBoard
      detail={detail}
      onCreate={onCreate}
      onEditStages={onEditStages}
      onOpenWebhooks={onOpenWebhooks}
    />,
    {
      initialEntries: [path],
    },
  );

const card = () => screen.findByRole("article", { name: "Ana Souza" });

const pickFromMenu = async (item: string) => {
  await userEvent.click(
    within(await card()).getByRole("button", { name: "Ações de Ana Souza" }),
  );
  await userEvent.click(await screen.findByRole("menuitem", { name: item }));
};

beforeEach(() => {
  vi.resetAllMocks();
  tags.list.mockResolvedValue([VIP, QUENTE]);
  agents.list.mockResolvedValue([
    SDR,
    makeAgent({ id: "off", name: "Desligado", active: false }),
  ]);
  pipeline.getDealHistory.mockResolvedValue({ events: [] });
  pipeline.getBoard.mockResolvedValue({
    stages: [
      { stageId: "s0", count: 1 },
      { stageId: "s1", count: 0 },
      { stageId: "s2", count: 0 },
    ],
    total: 1,
    open: 1,
    won: 0,
    lost: 0,
  });
  pipeline.listDeals.mockImplementation(
    (_id: string, input: { stageId: string }) =>
      Promise.resolve({
        deals: input.stageId === "s0" ? [ana] : [],
        nextCursor: null,
      }),
  );
  pipeline.getDeal.mockResolvedValue(ana);
  contacts.get.mockResolvedValue(makeContact({ tags: [VIP] }));
  contacts.update.mockResolvedValue(
    makeContact({ name: "Ana Lima", tags: [VIP] }),
  );
  tags.page.mockResolvedValue({ tags: [VIP, QUENTE], nextCursor: null });
  pipeline.listLostReasons.mockResolvedValue({
    reasons: [
      { id: "r1", label: "Preço" },
      { id: "r2", label: "Sem retorno" },
    ],
    nextCursor: null,
  });
  pipeline.updateDealStatus.mockImplementation(
    (_id: string, input: { status: DealCard["status"] }) =>
      Promise.resolve({ ...ana, status: input.status, stageId: "s2" }),
  );
  pipeline.deleteDeal.mockResolvedValue(undefined);
});

describe("DealsBoard", () => {
  it("selects loaded cards without opening a deal, confirms the destination and keeps only failures", async () => {
    const bia = { ...ana, id: "d2", contact: { ...ana.contact, name: "Bia" } };
    pipeline.listDeals.mockImplementation(
      (_id: string, { stageId }: { stageId: string }) =>
        Promise.resolve({
          deals: stageId === "s0" ? [ana, bia] : [],
          nextCursor: null,
        }),
    );
    pipeline.bulkDeals.mockResolvedValue({
      succeeded: 1,
      failed: [{ id: "d2", code: "DEAL_NOT_FOUND" }],
    });
    render();
    await userEvent.click(within(await card()).getByRole("checkbox"));
    expect(pipeline.getDeal).not.toHaveBeenCalled();
    await userEvent.click(
      screen.getByRole("checkbox", {
        name: /Selecionar negócios carregados em Base/,
      }),
    );
    const bar = screen.getByRole("region", {
      name: "Ações nos negócios selecionados",
    });
    expect(bar).toHaveTextContent("2 selecionados");
    await userEvent.click(
      within(bar).getByRole("button", { name: "Mover para" }),
    );
    expect(
      screen.queryByRole("menuitem", { name: "Concluído" }),
    ).not.toBeInTheDocument();
    await userEvent.click(
      await screen.findByRole("menuitem", { name: "Proposta" }),
    );
    expect(pipeline.bulkDeals).not.toHaveBeenCalled();
    const dialog = await screen.findByRole("dialog");
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Confirmar" }),
    );
    await waitFor(() =>
      expect(pipeline.bulkDeals).toHaveBeenCalledWith(
        "p1",
        { action: "move", stageId: "s1" },
        ["d1", "d2"],
      ),
    );
    await waitFor(() => expect(bar).toHaveTextContent("1 selecionado"));
    expect(
      screen.getByRole("checkbox", { name: "Selecionar negócio de Bia" }),
    ).toBeChecked();
  });

  it('shows each column with its count and its cards, and no "+" in Concluído', async () => {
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
    expect(screen.getByTitle("Etapa de entrada, fixa")).toHaveTextContent(
      "Entrada",
    );
    expect(screen.getByTitle("Etapa de saída, fixa")).toHaveTextContent(
      "Saída",
    );
    const counts = Array.from(
      document.querySelectorAll('[data-cy="pipeline-stage-count"]'),
    );
    expect(counts.map((count) => count.textContent)).toEqual([
      "11 negócio",
      "0Nenhum negócio",
      "0Nenhum negócio",
    ]);
    expect(
      screen.getByRole("button", { name: "Adicionar negócio em Base" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Adicionar negócio em Proposta" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Adicionar negócio em Concluído" }),
    ).not.toBeInTheDocument();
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
    pipeline.listDeals.mockImplementation(
      (_id: string, input: { stageId: string }) =>
        input.stageId === "s1"
          ? Promise.reject(new Error("offline"))
          : Promise.resolve({
              deals: input.stageId === "s0" ? [ana] : [],
              nextCursor: null,
            }),
    );
    render();
    const proposal = await screen.findByRole("region", { name: "Proposta" });
    const alert = await within(proposal).findByRole("alert");
    expect(alert).toHaveTextContent("Não foi possível carregar esta etapa.");

    pipeline.listDeals.mockResolvedValue({ deals: [], nextCursor: null });
    await userEvent.click(
      within(alert).getByRole("button", { name: "Tentar de novo" }),
    );
    expect(
      await within(proposal).findByText("Nenhum negócio nesta etapa."),
    ).toBeInTheDocument();
  });

  it("asks every column and the counts for the status in the address", async () => {
    render("/pipeline/p1?status=WON&sort=longestInStage");
    await waitFor(() =>
      expect(pipeline.getBoard).toHaveBeenCalledWith(
        "p1",
        { statuses: ["WON"] },
        expect.anything(),
      ),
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
    const dialog = await screen.findByRole("dialog", {
      name: "Marcar como perdido",
    });
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Motivo da perda" }),
    );
    await userEvent.click(
      await within(dialog).findByRole("option", { name: "Preço" }),
    );
    expect(pipeline.listLostReasons).toHaveBeenCalledWith(
      expect.objectContaining({ limit: 20 }),
      expect.anything(),
    );
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Marcar como perdido" }),
    );
    await waitFor(() =>
      expect(pipeline.updateDealStatus).toHaveBeenCalledWith("d1", {
        status: "LOST",
        lostReasonId: "r1",
      }),
    );
    await waitFor(() =>
      expect(
        screen.queryByRole("dialog", { name: "Marcar como perdido" }),
      ).not.toBeInTheDocument(),
    );
  });

  it("removes a deal after confirming", async () => {
    render();
    await pickFromMenu("Remover da pipeline");
    const dialog = await screen.findByRole("alertdialog", {
      name: "Remover Ana Souza da pipeline?",
    });
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Remover" }),
    );
    await waitFor(() => expect(pipeline.deleteDeal).toHaveBeenCalledWith("d1"));
    await waitFor(() =>
      expect(
        screen.queryByRole("alertdialog", {
          name: "Remover Ana Souza da pipeline?",
        }),
      ).not.toBeInTheDocument(),
    );
  });

  const openModal = async () => {
    await userEvent.click(
      within(await card()).getByRole("button", { name: "Ana Souza" }),
    );
    const dialog = await screen.findByRole("dialog", {
      name: "Editar negócio",
    });
    await waitFor(() => {
      if (!dialog.querySelector('[data-cy="pipeline-deal-modal"]'))
        throw new Error("loading");
    });
    return dialog;
  };

  it("opens the deal in a modal and confirms a won status on saving", async () => {
    render();
    const dialog = await openModal();
    expect(
      within(dialog).getByRole("tab", { name: "Negócio" }),
    ).toHaveAttribute("aria-selected", "true");
    expect(
      within(dialog).getByText(/Há 8 dias nesta etapa/),
    ).toBeInTheDocument();
    const save = within(dialog).getByRole("button", { name: "Salvar" });
    expect(save).toBeDisabled();

    await userEvent.selectOptions(
      within(dialog).getByRole("combobox", { name: "Status" }),
      "WON",
    );
    expect(
      within(dialog).getByRole("combobox", { name: "Etapa" }),
    ).toBeDisabled();
    await userEvent.click(save);
    const confirm = await screen.findByRole("dialog", {
      name: "Marcar como ganho",
    });
    await userEvent.click(
      within(confirm).getByRole("button", { name: "Marcar como ganho" }),
    );
    await waitFor(() =>
      expect(pipeline.updateDealStatus).toHaveBeenCalledWith("d1", {
        status: "WON",
      }),
    );
    await waitFor(() =>
      expect(
        screen.queryByRole("dialog", { name: "Editar negócio" }),
      ).not.toBeInTheDocument(),
    );
  });

  describe("a lost deal", () => {
    const lost: DealCard = {
      ...ana,
      stageId: "s2",
      status: "LOST",
      lostReason: "Preço",
      closedAt: new Date().toISOString(),
    };

    beforeEach(() => {
      pipeline.listDeals.mockImplementation(
        (_id: string, input: { stageId: string }) =>
          Promise.resolve({
            deals: input.stageId === "s2" ? [lost] : [],
            nextCursor: null,
          }),
      );
      pipeline.getDeal.mockResolvedValue(lost);
      pipeline.updateDealStatus.mockResolvedValue({
        ...lost,
        lostReason: "Sem retorno",
      });
    });

    it("keeps the reason off the card, on the badge's hover", async () => {
      render();
      const article = await card();
      expect(within(article).getByText("Perdido")).toBeInTheDocument();
      expect(within(article).queryByText("Preço")).not.toBeInTheDocument();

      await userEvent.hover(within(article).getByText("Perdido"));
      expect(
        await screen.findByText("Motivo da perda: Preço"),
      ).toBeInTheDocument();
    });

    it("has no reopen in the card's menu: it opens again from the modal", async () => {
      render();
      await userEvent.click(
        within(await card()).getByRole("button", {
          name: "Ações de Ana Souza",
        }),
      );
      expect(
        await screen.findByRole("menuitem", { name: "Abrir" }),
      ).toBeInTheDocument();
      expect(
        screen.queryByRole("menuitem", { name: "Reabrir" }),
      ).not.toBeInTheDocument();
    });

    it("takes the deal out of Concluído to the stage picked in the modal", async () => {
      pipeline.moveDeal.mockResolvedValue({
        ...lost,
        stageId: "s1",
        status: "OPEN",
        lostReason: null,
      });
      render();
      const dialog = await openModal();
      const stage = within(dialog).getByRole("combobox", { name: "Etapa" });
      expect(stage).toBeEnabled();
      await userEvent.selectOptions(stage, "s1");
      expect(
        within(dialog).getByRole("combobox", { name: "Status" }),
      ).toHaveValue("OPEN");

      await userEvent.click(
        within(dialog).getByRole("button", { name: "Salvar" }),
      );
      await waitFor(() =>
        expect(pipeline.moveDeal).toHaveBeenCalledWith("d1", {
          stageId: "s1",
        }),
      );
      expect(pipeline.updateDealStatus).not.toHaveBeenCalled();
    });

    it("opens it again where it came from when only the status changes", async () => {
      render();
      const dialog = await openModal();
      await userEvent.selectOptions(
        within(dialog).getByRole("combobox", { name: "Status" }),
        "OPEN",
      );
      await userEvent.click(
        within(dialog).getByRole("button", { name: "Salvar" }),
      );
      await waitFor(() =>
        expect(pipeline.updateDealStatus).toHaveBeenCalledWith("d1", {
          status: "OPEN",
        }),
      );
      expect(pipeline.moveDeal).not.toHaveBeenCalled();
    });

    it("lists the reason in the modal and saves another one", async () => {
      render();
      const dialog = await openModal();
      const reason = within(dialog).getByRole("button", {
        name: "Motivo da perda",
      });
      expect(reason).toHaveTextContent("Preço");
      expect(
        within(dialog).getByRole("button", { name: "Salvar" }),
      ).toBeDisabled();

      await userEvent.click(reason);
      await userEvent.click(
        await within(dialog).findByRole("option", { name: "Sem retorno" }),
      );
      await userEvent.click(
        within(dialog).getByRole("button", { name: "Salvar" }),
      );
      await waitFor(() =>
        expect(pipeline.updateDealStatus).toHaveBeenCalledWith("d1", {
          status: "LOST",
          lostReasonId: "r2",
        }),
      );
    });
  });

  it("sends the deal's tags once, as chosen, on saving", async () => {
    pipeline.setDealTags.mockResolvedValue({ ...ana, dealTags: [] });
    render();
    const dialog = await openModal();
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Tags do negócio" }),
    );
    const list = await screen.findByRole("listbox", {
      name: "Tags do negócio",
    });
    await userEvent.click(within(list).getByRole("option", { name: /VIP/ }));
    await userEvent.click(within(list).getByRole("option", { name: /Quente/ }));
    expect(pipeline.setDealTags).not.toHaveBeenCalled();

    await userEvent.click(
      within(dialog).getByRole("button", { name: "Salvar" }),
    );
    await waitFor(() => expect(pipeline.setDealTags).toHaveBeenCalledTimes(1));
    expect(pipeline.setDealTags).toHaveBeenCalledWith("d1", ["t1"]);
  });

  it("moves an open deal to the top of another stage on saving", async () => {
    pipeline.moveDeal.mockResolvedValue({ ...ana, stageId: "s1" });
    render();
    const dialog = await openModal();
    const select = within(dialog).getByRole("combobox", { name: "Etapa" });
    expect(
      within(select).queryByRole("option", { name: "Concluído" }),
    ).not.toBeInTheDocument();
    await userEvent.selectOptions(select, "s1");
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Salvar" }),
    );
    await waitFor(() =>
      expect(pipeline.moveDeal).toHaveBeenCalledWith("d1", { stageId: "s1" }),
    );
  });

  it("saves only the value that changed", async () => {
    pipeline.updateDeal.mockResolvedValue({ ...ana, valueCents: 990 });
    render();
    const dialog = await openModal();
    await userEvent.type(
      within(dialog).getByRole("textbox", { name: "Valor" }),
      "990",
    );
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Salvar" }),
    );
    await waitFor(() =>
      expect(pipeline.updateDeal).toHaveBeenCalledWith("d1", {
        valueCents: 990,
      }),
    );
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
    await userEvent.type(
      within(dialog).getByRole("textbox", { name: "Valor" }),
      "990",
    );
    pipeline.updateDeal.mockResolvedValue({ ...ana, valueCents: 990 });
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Salvar" }),
    );
    await waitFor(() =>
      expect(contacts.update).toHaveBeenCalledWith("c1", { name: "Ana Lima" }),
    );
    await waitFor(() =>
      expect(pipeline.updateDeal).toHaveBeenCalledWith("d1", {
        valueCents: 990,
      }),
    );
  });

  it("goes back to the contact tab when the contact is not valid, saving nothing", async () => {
    render();
    const dialog = await openModal();
    await userEvent.click(within(dialog).getByRole("tab", { name: "Contato" }));
    await userEvent.clear(
      await within(dialog).findByRole("textbox", { name: /Nome/ }),
    );
    await userEvent.click(within(dialog).getByRole("tab", { name: "Negócio" }));
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Salvar" }),
    );
    expect(
      await within(dialog).findByText("Informe o nome"),
    ).toBeInTheDocument();
    expect(
      within(dialog).getByRole("tab", { name: /Contato/ }),
    ).toHaveAttribute("aria-selected", "true");
    expect(contacts.update).not.toHaveBeenCalled();
  });

  describe("the assignee", () => {
    const withAgent: DealCard = { ...ana, assignee: SDR_ASSIGNEE };

    it("shows who a deal is with on its card, and nothing for nobody", async () => {
      pipeline.listDeals.mockImplementation(
        (_id: string, input: { stageId: string }) =>
          Promise.resolve({
            deals: input.stageId === "s0" ? [withAgent] : [],
            nextCursor: null,
          }),
      );
      const { unmount } = render();
      expect(
        within(await card()).getByRole("img", { name: "Responsável: SDR Bot" }),
      ).toBeInTheDocument();
      unmount();

      pipeline.listDeals.mockImplementation(
        (_id: string, input: { stageId: string }) =>
          Promise.resolve({
            deals: input.stageId === "s0" ? [ana] : [],
            nextCursor: null,
          }),
      );
      render();
      expect(
        (await card()).querySelector(
          '[data-cy="pipeline-deal-assignee-avatar"]',
        ),
      ).toBeNull();
    });

    it("asks every column and the counts for the deals of the agent chosen", async () => {
      render();
      await card();
      await userEvent.click(
        screen.getByRole("button", { name: /^Responsável/ }),
      );
      // Only the active agents are offered.
      expect(
        screen.queryByRole("menuitemradio", { name: "Desligado" }),
      ).not.toBeInTheDocument();
      await userEvent.click(
        await screen.findByRole("menuitemradio", { name: "SDR Bot" }),
      );
      await waitFor(() =>
        expect(pipeline.getBoard).toHaveBeenCalledWith(
          "p1",
          { assignee: { agentId: AGENT_ID } },
          expect.anything(),
        ),
      );
      expect(pipeline.listDeals).toHaveBeenCalledWith(
        "p1",
        expect.objectContaining({
          stageId: "s0",
          assignee: { agentId: AGENT_ID },
        }),
        expect.anything(),
      );
    });

    it("asks for the user's deals or nobody's from the address, and drops an agent it does not know", async () => {
      const first = render("/pipeline/p1?assignee=user");
      await waitFor(() =>
        expect(pipeline.getBoard).toHaveBeenCalledWith(
          "p1",
          { assignee: "user" },
          expect.anything(),
        ),
      );
      first.unmount();

      const second = render("/pipeline/p1?assignee=none");
      await waitFor(() =>
        expect(pipeline.getBoard).toHaveBeenCalledWith(
          "p1",
          { assignee: "none" },
          expect.anything(),
        ),
      );
      second.unmount();

      render("/pipeline/p1?assignee=11111111-2222-4333-8444-555555555555");
      await waitFor(() =>
        expect(pipeline.getBoard).toHaveBeenLastCalledWith(
          "p1",
          {},
          expect.anything(),
        ),
      );
    });

    it("hands the deal over from its modal at once, apart from the save", async () => {
      // The deal is read again after the hand-over, as the API has it then.
      pipeline.setDealAssignee.mockImplementation(() => {
        pipeline.getDeal.mockResolvedValue(withAgent);
        return Promise.resolve(SDR_ASSIGNEE);
      });
      render();
      const dialog = await openModal();
      await userEvent.click(
        within(dialog).getByRole("button", {
          name: "Responsável: Sem responsável",
        }),
      );
      await userEvent.click(
        await within(dialog).findByRole("menuitemradio", { name: "SDR Bot" }),
      );
      await waitFor(() =>
        expect(pipeline.setDealAssignee).toHaveBeenCalledWith("d1", {
          type: "agent",
          agentId: AGENT_ID,
        }),
      );
      expect(
        await within(dialog).findByRole("button", {
          name: "Responsável: SDR Bot",
        }),
      ).toBeInTheDocument();
      // Nothing is left to save, and the modal stays.
      expect(
        within(dialog).getByRole("button", { name: "Salvar" }),
      ).toBeDisabled();
      expect(pipeline.updateDeal).not.toHaveBeenCalled();
    });

    const agentBanner = () =>
      document.querySelector('[data-cy="pipeline-deal-agent-banner"]');

    it('says which agent holds the deal in its modal, and "Assumir" hands it to the user', async () => {
      const mine = { type: "user", id: "u1", name: "Demo" } as const;
      pipeline.getDeal.mockResolvedValue(withAgent);
      pipeline.setDealAssignee.mockImplementation(() => {
        pipeline.getDeal.mockResolvedValue({ ...ana, assignee: mine });
        return Promise.resolve(mine);
      });
      render();
      const dialog = await openModal();

      expect(agentBanner()).toHaveTextContent("SDR Bot cuida deste negócio");
      expect(agentBanner()).toHaveTextContent(
        "O que pede aprovação vai para você.",
      );
      await userEvent.click(
        within(dialog).getByRole("button", { name: "Assumir" }),
      );

      await waitFor(() =>
        expect(pipeline.setDealAssignee).toHaveBeenCalledWith("d1", {
          type: "user",
        }),
      );
      await waitFor(() => expect(agentBanner()).toBeNull());
      expect(
        within(dialog).getByRole("button", { name: "Responsável: Você" }),
      ).toBeInTheDocument();
      // The modal's own save had no part in it.
      expect(pipeline.updateDeal).not.toHaveBeenCalled();
    });

    it("has no banner for a deal with a person or with nobody", async () => {
      render();
      await openModal();

      expect(agentBanner()).toBeNull();
    });
  });

  describe("the history tab", () => {
    const AT = "2026-12-01T12:00:00.000Z";
    const event = <T extends object>(id: string, rest: T) => ({
      id,
      actor: null,
      source: "dashboard",
      aiActionId: null,
      pipelineName: "Inbound",
      occurredAt: AT,
      ...rest,
    });

    const openHistory = async () => {
      const dialog = await openModal();
      await userEvent.click(
        within(dialog).getByRole("tab", { name: "Histórico" }),
      );
      return dialog;
    };

    it("lists what happened to the deal: what, who and when", async () => {
      pipeline.getDealHistory.mockResolvedValue({
        events: [
          event("e3", {
            type: "action.requested",
            actor: SDR_ASSIGNEE,
            source: "mcp",
            aiActionId: "ac1",
            payload: { kind: "lose_deal", title: "Marcar como perdido" },
          }),
          event("e2", {
            type: "deal.stage_moved",
            actor: { type: "user", id: "u1", name: "Natan" },
            payload: {
              fromStageId: "s0",
              fromStageName: "Base",
              toStageId: "s1",
              toStageName: "Proposta",
            },
          }),
          event("e1", {
            type: "deal.created",
            source: "import",
            payload: {
              pipelineId: "p1",
              pipelineName: "Inbound",
              stageId: "s0",
              stageName: "Base",
            },
          }),
        ],
      });
      render();
      const dialog = await openHistory();
      expect(pipeline.getDealHistory).toHaveBeenCalledWith(
        "d1",
        expect.anything(),
      );
      const lines = await waitFor(() => {
        const found = Array.from(
          dialog.querySelectorAll('[data-cy="activity-event"]'),
        );
        if (found.length === 0) throw new Error("loading");
        return found;
      });
      expect(lines).toHaveLength(3);
      expect(lines[0]).toHaveTextContent(
        "Pediu aprovação: Marcar como perdido",
      );
      expect(lines[0]).toHaveTextContent("SDR Bot ·");
      expect(lines[1]).toHaveTextContent("Movido de Base para Proposta");
      // Its deal is the one open: the line does not name it.
      expect(lines[1]).toHaveTextContent(/Natan · \d/);
      expect(lines[2]).toHaveTextContent(
        "Negócio criado em Inbound, na etapa Base",
      );
      expect(lines[2]).toHaveTextContent("Pingo ·");
      expect(lines[2]?.querySelector("time")).toHaveAttribute("datetime", AT);
      // Only the line that came from an agent's action opens it.
      expect(
        within(dialog).getAllByRole("button", { name: "Ver ação" }),
      ).toHaveLength(1);
    });

    it("writes a note in the deal, on its own, and shows it with who wrote it", async () => {
      const user = { type: "user", id: "u1", name: "Natan" } as const;
      pipeline.getDealHistory.mockResolvedValueOnce({ events: [] });
      pipeline.getDealHistory.mockResolvedValue({
        events: [
          event("e2", {
            type: "deal.note_added",
            actor: SDR_ASSIGNEE,
            source: "mcp",
            payload: { noteId: "n2" },
          }),
          event("e1", {
            type: "deal.note_added",
            actor: user,
            payload: { noteId: "n1" },
          }),
        ],
        notes: { n1: "Quer proposta\nna segunda", n2: "Agendei a visita" },
      });
      pipeline.addDealNote.mockResolvedValue({
        id: "n1",
        dealId: "d1",
        text: "Quer proposta\nna segunda",
        author: user,
        createdAt: AT,
      });
      render();
      const dialog = await openHistory();
      const add = within(dialog).getByRole("button", {
        name: "Adicionar nota",
      });
      expect(add).toBeDisabled();
      const field = within(dialog).getByRole("textbox", { name: "Nova nota" });
      await userEvent.type(field, " Quer proposta{enter}na segunda ");
      await userEvent.click(add);
      expect(pipeline.addDealNote).toHaveBeenCalledWith(
        "d1",
        "Quer proposta\nna segunda",
      );
      expect(
        await within(dialog).findByText("Agendei a visita"),
      ).toBeInTheDocument();
      const lines = dialog.querySelectorAll('[data-cy="activity-event"]');
      expect(lines[0]).toHaveTextContent("SDR Bot ·");
      expect(lines[1]).toHaveTextContent(
        /Quer proposta\s+na segunda.*Natan ·/s,
      );
      expect(field).toHaveValue("");
      expect(pipeline.updateDeal).not.toHaveBeenCalled();
    });

    it("keeps what was typed when the note was not saved", async () => {
      pipeline.addDealNote.mockRejectedValue(new Error("offline"));
      render();
      const dialog = await openHistory();
      const field = within(dialog).getByRole("textbox", { name: "Nova nota" });
      await userEvent.type(field, "Quer proposta");
      await userEvent.click(
        within(dialog).getByRole("button", { name: "Adicionar nota" }),
      );
      await waitFor(() => expect(field).toBeEnabled());
      expect(field).toHaveValue("Quer proposta");
    });

    it("keeps the note being written on another tab, and saves it with the deal", async () => {
      pipeline.addDealNote.mockResolvedValue({
        id: "n1",
        dealId: "d1",
        text: "Quer proposta",
        author: null,
        createdAt: AT,
      });
      render();
      const dialog = await openHistory();
      await userEvent.type(
        within(dialog).getByRole("textbox", { name: "Nova nota" }),
        "Quer proposta",
      );
      await userEvent.click(
        within(dialog).getByRole("tab", { name: "Contato" }),
      );
      await userEvent.click(
        within(dialog).getByRole("tab", { name: "Histórico" }),
      );
      expect(
        within(dialog).getByRole("textbox", { name: "Nova nota" }),
      ).toHaveValue("Quer proposta");
      await userEvent.click(
        within(dialog).getByRole("button", { name: "Salvar" }),
      );
      await waitFor(() =>
        expect(pipeline.addDealNote).toHaveBeenCalledWith(
          "d1",
          "Quer proposta",
        ),
      );
    });

    it("reads the history only when its tab opens, and says when there is none", async () => {
      render();
      const dialog = await openModal();
      expect(pipeline.getDealHistory).not.toHaveBeenCalled();
      await userEvent.click(
        within(dialog).getByRole("tab", { name: "Histórico" }),
      );
      expect(
        await within(dialog).findByText("Sem histórico ainda"),
      ).toBeInTheDocument();
    });

    it("says when the history cannot be read, and reads it again on demand", async () => {
      pipeline.getDealHistory.mockRejectedValueOnce(new Error("offline"));
      render();
      const dialog = await openHistory();
      expect(
        await within(dialog).findByText(
          "Não foi possível carregar o histórico.",
        ),
      ).toBeInTheDocument();
      await userEvent.click(
        within(dialog).getByRole("button", { name: "Tentar de novo" }),
      );
      expect(
        await within(dialog).findByText("Sem histórico ainda"),
      ).toBeInTheDocument();
    });

    it("opens the agent's action a line came from", async () => {
      pipeline.getDealHistory.mockResolvedValue({
        events: [
          event("e1", {
            type: "action.failed",
            actor: SDR_ASSIGNEE,
            source: "mcp",
            aiActionId: "ac1",
            payload: {
              kind: "lose_deal",
              title: "Marcar como perdido",
            },
          }),
        ],
      });
      aiActions.getById.mockResolvedValue(
        makeAiActionDetail({
          id: "ac1",
          title: "Marcar Odonto Prime como perdido",
          status: "failed",
        }),
      );
      render();
      const dialog = await openHistory();
      await userEvent.click(
        await within(dialog).findByRole("button", { name: "Ver ação" }),
      );
      expect(aiActions.getById).toHaveBeenCalledWith("ac1", expect.anything());
      expect(
        await screen.findByRole("dialog", {
          name: /Marcar Odonto Prime como perdido/,
        }),
      ).toBeInTheDocument();
    });
  });
});

vi.mock("@/modules/auth", async (original) => ({
  ...(await original<typeof import("@/modules/auth")>()),
  useAuth: () => ({
    user: { active: { role: "ADMIN", features: ["PIPELINE", "AI_ACTIONS"] } },
  }),
}));
