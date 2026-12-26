import { beforeEach, describe, expect, it, vi } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { makeAgent, makeAiAction, makeAiActionDetail } from "@/test/factories";
import { renderWithProviders } from "@/test/render";

const repositories = vi.hoisted(() => ({
  agents: {
    list: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    remove: vi.fn(),
  },
  aiActions: {
    list: vi.fn(),
    getById: vi.fn(),
    summary: vi.fn(),
    assume: vi.fn(),
    approve: vi.fn(),
    refuse: vi.fn(),
    adjust: vi.fn(),
    close: vi.fn(),
    confirm: vi.fn(),
    retry: vi.fn(),
  },
}));
vi.mock("@/core/di/repositories", () => ({ repositories }));

const toasts = vi.hoisted(() => ({ create: vi.fn() }));
vi.mock("@/components/ui/toaster", () => ({
  toaster: toasts,
  Toaster: () => null,
}));

const { AiActionsPage } = await import("./AiActionsPage");

const { agents, aiActions } = repositories;
const SECRET = "whsec_0123456789abcdef";

const renderTab = (tab: "pending" | "history" | "agents") =>
  renderWithProviders(<AiActionsPage />, {
    initialEntries: [
      tab === "pending" ? "/ai-actions" : `/ai-actions?tab=${tab}`,
    ],
  });
const renderAgents = () => renderTab("agents");

/** What the list was last asked for. */
const lastListRequest = () => aiActions.list.mock.lastCall?.[0];
const toastTitles = () =>
  toasts.create.mock.calls.map(([toast]) => toast.title);

const APPROVAL = makeAiAction({
  id: "ac1",
  title: "Marcar Odonto Prime como perdido",
  target: { type: "deal", label: "Inbound › Proposta" },
  dealId: "d1",
  pipelineId: "p1",
  expiresAt: new Date(Date.now() + 5.5 * 3_600_000).toISOString(),
});
const HANDOFF = makeAiAction({
  id: "ac2",
  kind: "handoff",
  mode: "handoff",
  status: "handoff_open",
  title: "Cliente pediu para falar com uma pessoa",
  agent: { id: "a2", key: "follow-up", name: "Follow-up", color: 2 },
  target: { type: "chat", label: "Bruno" },
  chatId: "c9",
  dealId: null,
  pipelineId: null,
});

const rowOf = (name: string) =>
  screen
    .getAllByRole("row")
    .find(
      (row) =>
        row.getAttribute("data-cy") === "data-table-row" &&
        row.textContent?.includes(name),
    ) as HTMLElement;

beforeEach(() => {
  vi.resetAllMocks();
  agents.list.mockResolvedValue([
    makeAgent({ id: "a1", key: "sdr-bot", name: "SDR Bot", source: "mcp" }),
    makeAgent({
      id: "a2",
      key: "follow-up",
      name: "Follow-up",
      color: 2,
      active: false,
      stats: { actions: 12, pending: 2, attending: 5 },
    }),
  ]);
  aiActions.summary.mockResolvedValue({ pending: 0 });
  aiActions.list.mockResolvedValue({ items: [], nextCursor: null });
  aiActions.getById.mockImplementation((id: string) =>
    Promise.resolve(makeAiActionDetail({ ...APPROVAL, id })),
  );
});

describe("AiActionsPage: the agents", () => {
  it("lists each agent with where it came from, its state and its approvals", async () => {
    renderAgents();
    await screen.findByRole("table", { name: "Agentes" });

    const sdr = rowOf("SDR Bot");
    expect(sdr).toHaveTextContent("Criado pelo MCP · sdr-bot");
    expect(sdr).toHaveTextContent("Ativo");
    expect(sdr).toHaveTextContent(/\d+ com aprovação/);
    expect(rowOf("Follow-up")).toHaveTextContent("Desligado");
    expect(
      screen.getByText(
        "Se o MCP usar um agente que não existe, ele aparece aqui sozinho.",
      ),
    ).toBeInTheDocument();
  });

  it("filters by name or by id", async () => {
    renderAgents();
    await screen.findByRole("table", { name: "Agentes" });

    await userEvent.type(
      screen.getByRole("textbox", { name: "Buscar agente ou ID" }),
      "follow",
    );
    await waitFor(() =>
      expect(screen.queryByText("SDR Bot")).not.toBeInTheDocument(),
    );
    expect(rowOf("Follow-up")).toBeInTheDocument();
  });

  it("invites to create the first agent", async () => {
    agents.list.mockResolvedValue([]);
    renderAgents();

    expect(await screen.findByText("Nenhum agente ainda")).toBeInTheDocument();
  });

  it("creates an agent with its approvals, and shows the webhook's secret once", async () => {
    const created = makeAgent({
      id: "a9",
      key: "agendador",
      name: "Agendador",
    });
    agents.create.mockResolvedValue({
      agent: created,
      responseWebhookSecret: SECRET,
    });
    renderAgents();
    await screen.findByRole("table", { name: "Agentes" });

    await userEvent.click(screen.getByRole("button", { name: "Novo agente" }));
    const form = await screen.findByRole("dialog", { name: "Novo agente" });
    const save = within(form).getByRole("button", { name: "Salvar" });
    expect(save).toBeDisabled();
    await userEvent.type(within(form).getByLabelText("Nome"), "Agendador");
    await userEvent.click(within(form).getByRole("radio", { name: "Verde" }));
    await userEvent.type(
      within(form).getByLabelText("Webhook do agente"),
      "https://a.example/hook",
    );

    await userEvent.click(within(form).getByRole("tab", { name: "Aprovação" }));
    const reply = within(form).getByRole("radiogroup", {
      name: "Responder no chat",
    });
    await userEvent.click(
      within(reply).getByRole("radio", { name: "Não pode" }),
    );
    // What can never run without a person has "Direto" off.
    const remove = within(form).getByRole("radiogroup", {
      name: "Excluir contatos",
    });
    expect(
      within(remove).getByRole("radio", { name: "Direto" }),
    ).toBeDisabled();

    await userEvent.click(save);

    expect(agents.create).toHaveBeenCalledWith(
      expect.objectContaining({
        name: "Agendador",
        color: 4,
        active: true,
        responseWebhookUrl: "https://a.example/hook",
        policy: expect.objectContaining({
          send_message: "blocked",
          delete_contacts: "approval",
        }),
      }),
    );
    const secret = await screen.findByRole("dialog", {
      name: "Segredo do webhook",
    });
    expect(within(secret).getByText(SECRET)).toBeInTheDocument();
    await userEvent.click(
      within(secret).getByRole("button", { name: "Concluir" }),
    );
    await waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
    );
    expect(screen.queryByText(SECRET)).not.toBeInTheDocument();
  });

  it("refuses a webhook that is not https", async () => {
    renderAgents();
    await screen.findByRole("table", { name: "Agentes" });
    await userEvent.click(screen.getByRole("button", { name: "Novo agente" }));
    const form = await screen.findByRole("dialog", { name: "Novo agente" });
    await userEvent.type(within(form).getByLabelText("Nome"), "Agendador");
    await userEvent.type(
      within(form).getByLabelText("Webhook do agente"),
      "http://a.example/hook",
    );
    await userEvent.click(within(form).getByRole("button", { name: "Salvar" }));

    expect(
      await within(form).findByText(
        "Use HTTPS com a porta 443 ou uma porta a partir de 1024.",
      ),
    ).toBeInTheDocument();
    expect(agents.create).not.toHaveBeenCalled();
  });

  it("opens an agent with its URL and saves only what changed", async () => {
    const agent = makeAgent({ id: "a1", key: "sdr-bot", name: "SDR Bot" });
    agents.list.mockResolvedValue([agent]);
    agents.update.mockResolvedValue({ agent: { ...agent, name: "SDR" } });
    renderAgents();
    await screen.findByRole("table", { name: "Agentes" });

    await userEvent.click(rowOf("SDR Bot"));
    const form = await screen.findByRole("dialog", { name: "Editar agente" });
    expect(
      within(form).getByText(`${window.location.origin}/api/mcp/a/sdr-bot`),
    ).toBeInTheDocument();
    const name = within(form).getByLabelText("Nome");
    await userEvent.clear(name);
    await userEvent.type(name, "SDR");
    await userEvent.click(within(form).getByRole("button", { name: "Salvar" }));

    expect(agents.update).toHaveBeenCalledWith("a1", { name: "SDR" });
    await waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
    );
  });

  it("deletes an agent only after asking", async () => {
    agents.remove.mockResolvedValue(undefined);
    renderAgents();
    await screen.findByRole("table", { name: "Agentes" });

    await userEvent.click(rowOf("SDR Bot"));
    const form = await screen.findByRole("dialog", { name: "Editar agente" });
    await userEvent.click(
      within(form).getByRole("button", { name: "Excluir" }),
    );
    const confirm = await screen.findByRole("alertdialog", {
      name: "Excluir agente",
    });
    expect(agents.remove).not.toHaveBeenCalled();
    await userEvent.click(
      within(confirm).getByRole("button", { name: "Excluir agente" }),
    );

    expect(agents.remove).toHaveBeenCalledWith("a1");
  });

  it("turns an agent off from its menu", async () => {
    const agent = makeAgent({ id: "a1", name: "SDR Bot" });
    agents.update.mockResolvedValue({ agent: { ...agent, active: false } });
    renderAgents();
    await screen.findByRole("table", { name: "Agentes" });

    await userEvent.click(
      screen.getByRole("button", { name: "Ações de SDR Bot" }),
    );
    await userEvent.click(
      await screen.findByRole("menuitem", { name: "Desligar agente" }),
    );

    expect(agents.update).toHaveBeenCalledWith("a1", { active: false });
  });

  it("warns that turning off cancels what the agent asked for", async () => {
    const agent = makeAgent({
      id: "a1",
      name: "SDR Bot",
      stats: { actions: 3, pending: 2, attending: 0 },
    });
    agents.list.mockResolvedValue([agent]);
    agents.update.mockResolvedValue({ agent: { ...agent, active: false } });
    renderAgents();
    await screen.findByRole("table", { name: "Agentes" });

    await userEvent.click(
      screen.getByRole("button", { name: "Ações de SDR Bot" }),
    );
    await userEvent.click(
      await screen.findByRole("menuitem", { name: "Desligar agente" }),
    );
    const confirm = await screen.findByRole("alertdialog", {
      name: "Desligar SDR Bot?",
    });
    expect(agents.update).not.toHaveBeenCalled();
    await userEvent.click(
      within(confirm).getByRole("button", { name: "Desligar agente" }),
    );

    expect(agents.update).toHaveBeenCalledWith("a1", { active: false });
  });
});

describe("AiActionsPage: the tabs", () => {
  it("opens on Pendentes, with Histórico and Agentes after it", async () => {
    renderTab("pending");

    expect(
      (await screen.findAllByRole("tab")).map((tab) => tab.textContent),
    ).toEqual(["Pendentes", "Histórico", "Agentes"]);
    expect(screen.getByRole("tab", { name: "Pendentes" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    expect(await screen.findByText("Nada esperando você")).toBeInTheDocument();
    expect(
      screen.getByText(
        "Pedidos e repasses dos agentes aparecem aqui e no seu WhatsApp.",
      ),
    ).toBeInTheDocument();
  });

  it("counts what waits on the Pendentes tab, and nothing at zero", async () => {
    aiActions.summary.mockResolvedValue({ pending: 4 });
    renderTab("pending");

    expect(
      await screen.findByRole("tab", { name: /^Pendentes\s*4$/ }),
    ).toBeInTheDocument();
  });

  it("opens the tab of the link, and Pendentes for one it does not know", async () => {
    const { unmount } = renderTab("history");
    expect(
      await screen.findByRole("tab", { name: "Histórico" }),
    ).toHaveAttribute("aria-selected", "true");
    unmount();

    renderWithProviders(<AiActionsPage />, {
      initialEntries: ["/ai-actions?tab=nope"],
    });
    expect(
      await screen.findByRole("tab", { name: "Pendentes" }),
    ).toHaveAttribute("aria-selected", "true");
  });

  it("shows what each agent did and goes to its history from the menu", async () => {
    renderAgents();
    await screen.findByRole("table", { name: "Agentes" });
    expect(
      screen
        .getAllByRole("columnheader")
        .map((header) => header.textContent)
        .filter(Boolean),
    ).toEqual([
      "Agente",
      "Status",
      "Aprovação",
      "Ações",
      "Pendentes",
      "Atendendo",
    ]);
    expect(
      within(rowOf("Follow-up"))
        .getAllByRole("cell")
        .slice(3, 6)
        .map((cell) => cell.textContent),
    ).toEqual(["12", "2", "5"]);

    await userEvent.click(
      screen.getByRole("button", { name: "Ações de Follow-up" }),
    );
    await userEvent.click(
      await screen.findByRole("menuitem", { name: "Ver histórico" }),
    );

    await screen.findByRole("table", { name: "Histórico" });
    expect(screen.getByRole("tab", { name: "Histórico" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    // Everything it did, whenever: no period.
    await waitFor(() =>
      expect(lastListRequest()).toEqual({ tab: "history", agentIds: ["a2"] }),
    );
    expect(
      screen.getByRole("button", { name: "Agente: Follow-up" }),
    ).toBeInTheDocument();
  });
});

describe("AiActionsPage: Pendentes", () => {
  beforeEach(() => {
    aiActions.summary.mockResolvedValue({ pending: 2 });
    aiActions.list.mockResolvedValue({
      items: [APPROVAL, HANDOFF],
      nextCursor: null,
    });
  });

  it("shows what was approved as running, with no answer to give", async () => {
    aiActions.list.mockResolvedValue({
      items: [{ ...APPROVAL, status: "approved", expiresAt: null }],
      nextCursor: null,
    });
    renderTab("pending");
    await screen.findByRole("table", { name: "Pendentes" });

    const row = rowOf("Marcar Odonto Prime");
    expect(row).toHaveTextContent("Executando");
    expect(within(row).queryByRole("button")).not.toBeInTheDocument();
  });

  it("asks the agent for a change, with a reason it has to have", async () => {
    aiActions.adjust.mockResolvedValue(
      makeAiActionDetail({ ...APPROVAL, status: "refused" }),
    );
    renderTab("pending");
    await screen.findByRole("table", { name: "Pendentes" });

    await userEvent.click(
      within(rowOf("Marcar Odonto Prime")).getByRole("button", {
        name: "Pedir ajuste",
      }),
    );
    const dialog = await screen.findByRole("dialog", { name: "Pedir ajuste" });
    const send = within(dialog).getByRole("button", {
      name: "Enviar ao agente",
    });
    const reason = within(dialog).getByRole("textbox", {
      name: "O que precisa mudar",
    });
    await userEvent.type(reason, "   ");
    expect(send).toBeDisabled();
    await userEvent.type(reason, "Tente mais uma semana");
    await userEvent.click(send);

    await waitFor(() =>
      expect(aiActions.adjust).toHaveBeenCalledWith(
        "ac1",
        "Tente mais uma semana",
      ),
    );
    await waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
    );
    expect(toastTitles()).toContain(
      "Ajuste pedido. SDR Bot continua com o trabalho.",
    );
  });

  it("gives a handoff back to its agent", async () => {
    aiActions.close.mockResolvedValue(
      makeAiActionDetail({ ...HANDOFF, status: "handoff_closed" }),
    );
    renderTab("pending");
    await screen.findByRole("table", { name: "Pendentes" });

    await userEvent.click(
      within(rowOf("Cliente pediu")).getByRole("button", {
        name: "Devolver ao agente",
      }),
    );

    await waitFor(() => expect(aiActions.close).toHaveBeenCalledWith("ac2"));
  });

  it("lists each request with its agent, its type, its context and until when it can be answered", async () => {
    renderTab("pending");
    await screen.findByRole("table", { name: "Pendentes" });

    expect(lastListRequest()).toEqual({ tab: "pending" });
    const approval = rowOf("Marcar Odonto Prime como perdido");
    expect(approval).toHaveTextContent("SDR Bot");
    expect(approval).toHaveTextContent("Aprovação");
    expect(approval).toHaveTextContent("Inbound › Proposta");
    expect(
      within(approval).getByRole("button", { name: "Aprovar" }),
    ).toBeInTheDocument();
    expect(
      within(approval).getByRole("button", { name: "Recusar e assumir" }),
    ).toBeInTheDocument();

    const handoff = rowOf("Cliente pediu para falar com uma pessoa");
    expect(handoff).toHaveTextContent("Follow-up");
    expect(handoff).toHaveTextContent("Repasse");
    expect(handoff).toHaveTextContent("Chat");
    expect(
      within(handoff).getByRole("button", { name: "Assumir" }),
    ).toBeInTheDocument();
    expect(
      within(handoff).queryByRole("button", { name: "Aprovar" }),
    ).not.toBeInTheDocument();
    // Only an approval has a deadline.
    expect(approval).toHaveTextContent(/Vence em 5 h/);
    expect(handoff).not.toHaveTextContent(/Vence/);
  });

  it("approves on the line without opening it", async () => {
    aiActions.approve.mockResolvedValue(
      makeAiActionDetail({ ...APPROVAL, status: "approved" }),
    );
    renderTab("pending");
    await screen.findByRole("table", { name: "Pendentes" });

    await userEvent.click(
      within(rowOf("Marcar Odonto Prime")).getByRole("button", {
        name: "Aprovar",
      }),
    );

    await waitFor(() => expect(aiActions.approve).toHaveBeenCalledWith("ac1"));
    await waitFor(() =>
      expect(toastTitles()).toContain("Aprovado. Executando agora."),
    );
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    // The list and the badge are read again.
    await waitFor(() =>
      expect(aiActions.list.mock.calls.length).toBeGreaterThan(1),
    );
    expect(aiActions.summary.mock.calls.length).toBeGreaterThan(1);
  });

  it("refuses on the line and says what came to the user", async () => {
    aiActions.refuse.mockResolvedValue(
      makeAiActionDetail({ ...APPROVAL, status: "refused" }),
    );
    renderTab("pending");
    await screen.findByRole("table", { name: "Pendentes" });

    await userEvent.click(
      within(rowOf("Marcar Odonto Prime")).getByRole("button", {
        name: "Recusar e assumir",
      }),
    );

    await waitFor(() => expect(aiActions.refuse).toHaveBeenCalledWith("ac1"));
    await waitFor(() =>
      expect(toastTitles()).toContain("Recusado. O negócio passou para você."),
    );
  });

  it("takes a handoff on the line", async () => {
    aiActions.assume.mockResolvedValue(
      makeAiActionDetail({ ...HANDOFF, status: "handoff_assumed" }),
    );
    renderTab("pending");
    await screen.findByRole("table", { name: "Pendentes" });

    await userEvent.click(
      within(rowOf("Cliente pediu")).getByRole("button", { name: "Assumir" }),
    );

    await waitFor(() => expect(aiActions.assume).toHaveBeenCalledWith("ac2"));
    await waitFor(() =>
      expect(toastTitles()).toContain(
        "Você assumiu. Follow-up parou de agir aqui.",
      ),
    );
  });

  it("groups the requests by type, with how many of each", async () => {
    renderTab("pending");
    await screen.findByRole("table", { name: "Pendentes" });
    expect(screen.queryByRole("rowgroup")).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole("radio", { name: "Por tipo" }));

    const approvals = screen.getByRole("rowgroup", { name: "Aprovações" });
    const handoffs = screen.getByRole("rowgroup", { name: "Repasses" });
    expect(within(approvals).getByRole("rowheader")).toHaveTextContent(
      "Aprovações1",
    );
    expect(approvals).toHaveTextContent("Marcar Odonto Prime");
    expect(handoffs).toHaveTextContent("Cliente pediu");
  });

  it("filters by the search, the agent and the type, and clears them", async () => {
    renderTab("pending");
    await screen.findByRole("table", { name: "Pendentes" });
    expect(
      screen.queryByRole("button", { name: "Limpar filtros" }),
    ).not.toBeInTheDocument();
    // Pendentes has no period and no status.
    expect(
      screen.queryByRole("button", { name: /^Período/ }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /^Status/ }),
    ).not.toBeInTheDocument();

    await userEvent.type(
      screen.getByRole("textbox", { name: "Buscar ação" }),
      "odonto",
    );
    await userEvent.click(
      screen.getByRole("button", { name: "Agente: Todos os agentes" }),
    );
    await userEvent.click(
      await screen.findByRole("menuitemradio", { name: "SDR Bot" }),
    );
    await userEvent.click(screen.getByRole("button", { name: "Tipo: Tudo" }));
    await userEvent.click(
      await screen.findByRole("menuitemradio", { name: "Negócio" }),
    );

    await waitFor(() =>
      expect(lastListRequest()).toEqual({
        tab: "pending",
        agentIds: ["a1"],
        targetTypes: ["deal"],
        search: "odonto",
      }),
    );

    aiActions.list.mockResolvedValue({ items: [], nextCursor: null });
    await userEvent.type(
      screen.getByRole("textbox", { name: "Buscar ação" }),
      "x",
    );
    expect(
      await screen.findByText("Nada com esses filtros"),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Ajuste os filtros para ver outros pedidos."),
    ).toBeInTheDocument();

    await userEvent.click(
      screen.getAllByRole("button", {
        name: "Limpar filtros",
      })[0] as HTMLElement,
    );
    await waitFor(() => expect(lastListRequest()).toEqual({ tab: "pending" }));
    expect(screen.getByRole("textbox", { name: "Buscar ação" })).toHaveValue(
      "",
    );
  });
});

describe("AiActionsPage: Histórico", () => {
  const DONE = makeAiAction({
    id: "h1",
    status: "executed",
    title: "Enviar a campanha Reengajamento",
    target: { type: "campaign", label: "Reengajamento" },
    decidedBy: { id: "u1", name: "Ana Souza" },
    decidedVia: "whatsapp",
  });
  const BLOCKED = makeAiAction({
    id: "h2",
    mode: "direct",
    status: "blocked",
    title: "Excluir 12 contatos",
    target: { type: "contact", label: "12 contatos" },
  });
  const DIRECT = makeAiAction({
    id: "h3",
    mode: "direct",
    status: "executed",
    title: "Responder no chat",
    target: { type: "chat", label: "Bruno" },
  });

  beforeEach(() => {
    aiActions.list.mockResolvedValue({
      items: [DONE, BLOCKED, DIRECT],
      nextCursor: null,
    });
  });

  it("opens on today and shows how each action ended and who decided", async () => {
    renderTab("history");
    await screen.findByRole("table", { name: "Histórico" });

    const request = lastListRequest();
    expect(request.tab).toBe("history");
    const from = new Date(request.from);
    expect([from.getHours(), from.getMinutes()]).toEqual([0, 0]);
    expect(from.toDateString()).toBe(new Date().toDateString());
    expect(new Date(request.to).getTime() - from.getTime()).toBeGreaterThan(
      22 * 3_600_000,
    );
    expect(
      screen.getByRole("button", { name: "Período: Hoje" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Limpar filtros" }),
    ).not.toBeInTheDocument();

    const done = rowOf("Enviar a campanha");
    expect(done).toHaveTextContent("Campanha de e-mail");
    expect(done).toHaveTextContent("Executada");
    expect(done).toHaveTextContent("Ana · WhatsApp");
    const blocked = rowOf("Excluir 12 contatos");
    expect(blocked).toHaveTextContent("12 contatos");
    expect(blocked).toHaveTextContent("Não pode");
    expect(blocked).toHaveTextContent("Política");
    const direct = rowOf("Responder no chat");
    expect(direct).toHaveTextContent("Executada");
    expect(direct).toHaveTextContent("Direto");
    expect(screen.getByText("3 ações")).toBeInTheDocument();
    // An answer is never given from the history.
    expect(
      screen.queryByRole("button", { name: "Aprovar" }),
    ).not.toBeInTheDocument();
  });

  it("filters by status and period, and loads the next page", async () => {
    aiActions.list.mockResolvedValue({ items: [DONE], nextCursor: "c2" });
    renderTab("history");
    await screen.findByRole("table", { name: "Histórico" });

    await userEvent.click(
      screen.getByRole("button", { name: "Status: Todos os status" }),
    );
    await userEvent.click(
      await screen.findByRole("menuitemradio", { name: "Vencida" }),
    );
    await userEvent.click(
      screen.getByRole("button", { name: "Período: Hoje" }),
    );
    await userEvent.click(
      await screen.findByRole("menuitemradio", { name: "Tudo" }),
    );
    await waitFor(() =>
      expect(lastListRequest()).toEqual({
        tab: "history",
        statuses: ["expired"],
      }),
    );
    expect(
      screen.getByRole("button", { name: "Limpar filtros" }),
    ).toBeInTheDocument();

    aiActions.list.mockResolvedValue({ items: [BLOCKED], nextCursor: null });
    await userEvent.click(
      await screen.findByRole("button", { name: "Carregar mais" }),
    );
    await waitFor(() =>
      expect(lastListRequest()).toEqual({
        tab: "history",
        statuses: ["expired"],
        cursor: "c2",
      }),
    );
    expect(await screen.findByText("2 ações")).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Carregar mais" }),
    ).not.toBeInTheDocument();
  });

  it("says so when nothing matches", async () => {
    aiActions.list.mockResolvedValue({ items: [], nextCursor: null });
    renderTab("history");

    expect(
      await screen.findByText("Nenhuma ação encontrada"),
    ).toBeInTheDocument();
  });
});

describe("AiActionsPage: the action's modal", () => {
  const openFrom = async (
    tab: "pending" | "history",
    line: ReturnType<typeof makeAiAction>,
    detail: Partial<ReturnType<typeof makeAiActionDetail>> = {},
  ) => {
    aiActions.list.mockResolvedValue({ items: [line], nextCursor: null });
    aiActions.getById.mockResolvedValue(
      makeAiActionDetail({ ...line, ...detail }),
    );
    renderTab(tab);
    await screen.findByRole("table");
    await userEvent.click(rowOf(line.title));
    const dialog = await screen.findByRole("dialog", { name: line.title });
    await within(dialog).findByText("Andamento");
    return dialog;
  };

  it("shows who asked, why, the agent's blocks and where to go", async () => {
    const dialog = await openFrom(
      "pending",
      makeAiAction({
        ...APPROVAL,
        summary: "Motivo: Preço",
        reason: "O contato fechou com outro fornecedor.",
        chatId: "c1",
      }),
      {
        body: {
          version: 1,
          blocks: [
            { type: "text", text: "O cliente respondeu ontem." },
            {
              type: "fields",
              items: [{ label: "Plano", value: "Anual" }],
            },
            { type: "message", text: "Fechamos com outro, obrigado." },
            { type: "list", items: ["Primeiro", "Segundo"] },
          ],
        },
      },
    );

    expect(aiActions.getById).toHaveBeenCalledWith("ac1", expect.anything());
    expect(dialog).toHaveTextContent("SDR Bot · Marcar negócio como perdido");
    expect(within(dialog).getByText("Aprovação")).toBeInTheDocument();
    expect(within(dialog).getByText("Aguardando")).toBeInTheDocument();
    expect(within(dialog).getByText("Motivo: Preço")).toBeInTheDocument();
    expect(within(dialog).getByText("Motivo")).toBeInTheDocument();
    expect(
      within(dialog).getByText("O contato fechou com outro fornecedor."),
    ).toBeInTheDocument();

    const body = dialog.querySelector(
      '[data-cy="ai-action-body"]',
    ) as HTMLElement;
    expect(
      [...body.querySelectorAll("[data-block]")].map((block) =>
        block.getAttribute("data-block"),
      ),
    ).toEqual(["text", "fields", "message", "list"]);
    expect(
      within(body).getByText("O cliente respondeu ontem."),
    ).toBeInTheDocument();
    expect(within(body).getByRole("term")).toHaveTextContent("Plano");
    expect(within(body).getByRole("definition")).toHaveTextContent("Anual");
    expect(
      within(body).getByText("Fechamos com outro, obrigado."),
    ).toBeInTheDocument();
    expect(
      within(body)
        .getAllByRole("listitem")
        .map((item) => item.textContent),
    ).toEqual(["Primeiro", "Segundo"]);

    expect(
      within(dialog).getByRole("link", { name: "Abrir conversa" }),
    ).toHaveAttribute("href", "/inbox?chat=c1");
    expect(
      within(dialog).getByRole("link", { name: "Abrir negócio" }),
    ).toHaveAttribute("href", "/pipeline/p1");
    expect(within(dialog).getByText("Pedido de SDR Bot")).toBeInTheDocument();
    expect(within(dialog).getByText("Esperando decisão")).toBeInTheDocument();
  });

  it("says what a yes does, only while the action waits for it", async () => {
    const dialog = await openFrom("pending", APPROVAL, {
      approvalEffect: "O negócio vai para Perdidos e sai do funil.",
    });

    expect(within(dialog).getByText("Se você aprovar")).toBeInTheDocument();
    expect(
      within(dialog).getByText("O negócio vai para Perdidos e sai do funil."),
    ).toBeInTheDocument();
  });

  it("has no such line without an effect, nor on a handoff", async () => {
    const dialog = await openFrom("pending", HANDOFF, {
      approvalEffect: "Nada disso vale para um repasse.",
    });

    expect(within(dialog).queryByText("Se você aprovar")).toBeNull();
  });

  it("approves from the modal and closes it", async () => {
    aiActions.approve.mockResolvedValue(
      makeAiActionDetail({ ...APPROVAL, status: "approved" }),
    );
    const dialog = await openFrom("pending", APPROVAL);

    expect(
      within(dialog).getByRole("button", { name: "Recusar e assumir" }),
    ).toBeInTheDocument();
    expect(
      within(dialog).queryByRole("button", { name: "Assumir" }),
    ).not.toBeInTheDocument();
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Aprovar" }),
    );

    await waitFor(() => expect(aiActions.approve).toHaveBeenCalledWith("ac1"));
    await waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
    );
    expect(toastTitles()).toContain("Aprovado. Executando agora.");
  });

  it("refuses from the modal; with no chat or deal nothing comes to the user", async () => {
    const loose = makeAiAction({
      ...APPROVAL,
      dealId: null,
      pipelineId: null,
      target: { type: "campaign", label: "Reengajamento" },
    });
    aiActions.refuse.mockResolvedValue(
      makeAiActionDetail({ ...loose, status: "refused" }),
    );
    const dialog = await openFrom("pending", loose);

    expect(within(dialog).queryByRole("link")).not.toBeInTheDocument();
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Recusar" }),
    );

    await waitFor(() => expect(aiActions.refuse).toHaveBeenCalledWith("ac1"));
    await waitFor(() => expect(toastTitles()).toContain("Recusado."));
  });

  it("takes a handoff from the modal", async () => {
    aiActions.assume.mockResolvedValue(
      makeAiActionDetail({ ...HANDOFF, status: "handoff_assumed" }),
    );
    const dialog = await openFrom("pending", HANDOFF);

    expect(dialog).toHaveTextContent("Follow-up · Repasse");
    expect(
      within(dialog).getByText("Esperando alguém assumir"),
    ).toBeInTheDocument();
    expect(
      within(dialog).getByText(
        "Ao assumir, você vira o responsável e o agente para de agir aqui.",
      ),
    ).toBeInTheDocument();
    expect(
      within(dialog).queryByRole("button", { name: "Aprovar" }),
    ).not.toBeInTheDocument();
    expect(
      within(dialog).queryByRole("button", { name: "Recusar" }),
    ).not.toBeInTheDocument();
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Assumir" }),
    );

    await waitFor(() => expect(aiActions.assume).toHaveBeenCalledWith("ac2"));
    await waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
    );
  });

  it("asks for a change from the modal and closes both", async () => {
    aiActions.adjust.mockResolvedValue(
      makeAiActionDetail({ ...APPROVAL, status: "refused" }),
    );
    const dialog = await openFrom("pending", APPROVAL);
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Pedir ajuste" }),
    );
    const adjust = await screen.findByRole("dialog", { name: "Pedir ajuste" });
    await userEvent.type(within(adjust).getByRole("textbox"), "Espere mais");
    await userEvent.click(
      within(adjust).getByRole("button", { name: "Enviar ao agente" }),
    );

    await waitFor(() =>
      expect(aiActions.adjust).toHaveBeenCalledWith("ac1", "Espere mais"),
    );
    await waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
    );

    // The next one opens by itself, with nothing to adjust yet.
    await userEvent.click(rowOf(APPROVAL.title));
    await screen.findByRole("dialog", { name: APPROVAL.title });
    expect(
      screen.queryByRole("dialog", { name: "Pedir ajuste" }),
    ).not.toBeInTheDocument();
  });

  it("asks whether an action that stopped midway was done", async () => {
    const stopped = makeAiAction({
      ...APPROVAL,
      status: "unconfirmed",
      expiresAt: null,
    });
    aiActions.confirm.mockResolvedValue(
      makeAiActionDetail({ ...stopped, status: "executed" }),
    );
    const dialog = await openFrom("pending", stopped);

    expect(
      within(dialog).getByText("Esta ação parou no meio"),
    ).toBeInTheDocument();
    expect(
      within(dialog).getByRole("button", { name: "Tentar de novo" }),
    ).toBeEnabled();
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Já foi feito" }),
    );

    await waitFor(() => expect(aiActions.confirm).toHaveBeenCalledWith("ac1"));
    expect(aiActions.retry).not.toHaveBeenCalled();
  });

  it("shows the change that was asked for", async () => {
    const dialog = await openFrom(
      "history",
      makeAiAction({
        ...APPROVAL,
        status: "refused",
        expiresAt: null,
        decisionReason: "Ofereça 10%.",
      }),
    );

    expect(within(dialog).getByText("Ajuste pedido")).toBeInTheDocument();
    expect(within(dialog).getByText("Ofereça 10%.")).toBeInTheDocument();
  });

  it("only closes an action that is over, and tells what happened to it", async () => {
    const failed = makeAiAction({
      ...APPROVAL,
      id: "h9",
      status: "failed",
      error: "A campanha não tem público.",
      decidedBy: { id: "u1", name: "Ana Souza" },
      decidedVia: "dashboard",
    });
    const at = "2026-12-08T12:00:00.000Z";
    const dialog = await openFrom("history", failed, {
      events: [
        { id: "e1", type: "requested", detail: null, by: null, createdAt: at },
        {
          id: "e2",
          type: "notice_sent",
          detail: null,
          by: null,
          createdAt: at,
        },
        {
          id: "e3",
          type: "decided",
          detail: { decision: "approved", via: "dashboard" },
          by: null,
          createdAt: at,
        },
        {
          id: "e4",
          type: "failed",
          detail: { error: "x" },
          by: null,
          createdAt: at,
        },
        {
          id: "e5",
          type: "webhook_failed",
          detail: null,
          by: null,
          createdAt: at,
        },
      ],
    });

    expect(within(dialog).getByText("Falhou")).toBeInTheDocument();
    expect(within(dialog).getByText("O que deu errado")).toBeInTheDocument();
    expect(
      within(dialog).getByText("A campanha não tem público."),
    ).toBeInTheDocument();
    const timeline = dialog.querySelector(
      '[data-cy="ai-action-timeline"]',
    ) as HTMLElement;
    expect(
      within(timeline)
        .getAllByRole("listitem")
        .map((item) => item.querySelector("p")?.textContent),
    ).toEqual([
      "Pedido de SDR Bot",
      "Aviso enviado no WhatsApp",
      "Aprovado por Ana Souza no painel",
      "Falhou ao executar",
      "O webhook de resposta falhou",
    ]);

    for (const name of ["Aprovar", "Recusar", "Assumir"]) {
      expect(
        within(dialog).queryByRole("button", { name }),
      ).not.toBeInTheDocument();
    }
    // The X of the header and the button of the footer.
    const closes = within(dialog).getAllByRole("button", { name: "Fechar" });
    expect(closes).toHaveLength(2);
    await userEvent.click(closes[1] as HTMLElement);
    await waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
    );
  });
});

vi.mock("@/modules/auth", () => ({
  useAuth: () => ({
    user: { active: { role: "ADMIN", features: ["CONTACTS"] } },
  }),
}));
