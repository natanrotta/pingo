import { beforeEach, describe, expect, it, vi } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { makeAgent, makeAgentWork, makeWhatsAppDevice } from "@/test/factories";
import { renderWithProviders } from "@/test/render";

const repositories = vi.hoisted(() => ({
  agents: {
    list: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    remove: vi.fn(),
    listWorks: vi.fn(),
    workEvents: vi.fn(),
    workAttempts: vi.fn(),
    workExecutions: vi.fn(),
    resendWork: vi.fn(),
  },
  devices: { list: vi.fn() },
  pipeline: { listGroups: vi.fn() },
}));
vi.mock("@/core/di/repositories", () => ({ repositories }));

const toasts = vi.hoisted(() => ({ create: vi.fn() }));
vi.mock("@/components/ui/toaster", () => ({
  toaster: toasts,
  Toaster: () => null,
}));

const { AgentModal } = await import("./AgentModal");
const { agents, devices, pipeline } = repositories;
const onClose = vi.fn();
const AGENT = makeAgent({ id: "a1", name: "SDR Bot" });

const openTab = async (name: string, agent = AGENT) => {
  agents.list.mockResolvedValue([agent]);
  renderWithProviders(<AgentModal isOpen onClose={onClose} agent={agent} />);
  await userEvent.click(await screen.findByRole("tab", { name }));
};
const save = () =>
  userEvent.click(screen.getByRole("button", { name: "Salvar" }));

beforeEach(() => {
  vi.resetAllMocks();
  devices.list.mockResolvedValue([
    makeWhatsAppDevice({ id: "dv1", name: "Vendas" }),
  ]);
  pipeline.listGroups.mockResolvedValue([
    { id: "g1", name: "Clínicas", pipelines: [{ id: "p1", name: "Inbound" }] },
  ]);
  agents.update.mockResolvedValue({ agent: AGENT });
  agents.listWorks.mockResolvedValue({ items: [], nextCursor: null });
});

describe("AgentModal: what it hears", () => {
  it("saves the events, the origins with no owner and how a delivery ends", async () => {
    await openTab(
      "O que ele ouve",
      makeAgent({ responseWebhookUrl: "https://a.example/hook" }),
    );
    expect(
      screen.getByRole("checkbox", {
        name: "Pedido aprovado, recusado ou vencido",
      }),
    ).toBeChecked();
    // What agents ask for never wakes one.
    expect(
      screen.queryByRole("checkbox", { name: "Agente pediu aprovação" }),
    ).not.toBeInTheDocument();
    expect(devices.list).not.toHaveBeenCalled();

    await userEvent.click(
      screen.getByRole("checkbox", { name: "Negócio ganho" }),
    );
    await userEvent.click(
      screen.getByRole("checkbox", {
        name: "Ouvir também o que está sem responsável",
      }),
    );
    const origins = within(
      await screen.findByRole("group", {
        name: "Negócios sem responsável de quais origens",
      }),
    );
    await userEvent.click(
      origins.getByRole("radio", { name: "Só as escolhidas" }),
    );
    await save();
    expect(
      origins.getByText("Escolha pelo menos uma origem."),
    ).toBeInTheDocument();
    expect(agents.update).not.toHaveBeenCalled();

    await userEvent.click(
      await origins.findByRole("checkbox", { name: "Clínicas · Inbound" }),
    );
    await userEvent.click(
      screen.getByRole("checkbox", {
        name: "Só termina quando o agente confirma",
      }),
    );
    await save();
    expect(agents.update).toHaveBeenCalledWith("a1", {
      hears: { "deal.won": true },
      reach: { unassigned: true, pipelineIds: ["p1"], deviceIds: [] },
      confirmsDone: true,
    });
  });
});

describe("AgentModal: the queue", () => {
  it("has no queue before the agent is saved", async () => {
    renderWithProviders(<AgentModal isOpen onClose={onClose} agent={null} />);
    await screen.findByRole("tab", { name: "O que ele ouve" });
    expect(screen.queryByRole("tab", { name: "Fila" })).not.toBeInTheDocument();
  });

  it("says where the notice of waiting chats is turned on", async () => {
    await openTab("O que ele ouve");
    expect(screen.getByText(/work_next/)).toHaveTextContent("10 minutos");
    expect(
      screen.queryByRole("checkbox", {
        name: "Só termina quando o agente confirma",
      }),
    ).not.toBeInTheDocument();
    const where = /"Webhook programável" ligado/;
    expect(screen.queryByText(where)).not.toBeInTheDocument();
    await userEvent.click(
      screen.getByRole("checkbox", {
        name: "Conversas do agente esperando resposta",
      }),
    );
    expect(screen.getByText(where)).toBeInTheDocument();
  });

  it("traces events, actions and paginated retries without treating HTTP acceptance as work_done", async () => {
    agents.listWorks.mockResolvedValue({
      items: [
        makeAgentWork({
          id: "w",
          status: "done",
          via: "webhook",
          confirmedAt: null,
          actions: [{ id: "act", title: "Criar negócio", status: "executed" }],
        }),
      ],
      nextCursor: null,
    });
    agents.workEvents.mockResolvedValue({
      events: [
        {
          type: "contact.created",
          eventId: "e1",
          seq: 100,
          timestamp: AGENT.createdAt,
          source: "dashboard",
          data: {},
        },
      ],
      incomplete: true,
      nextAfter: null,
    });
    const attempt = {
      id: "try2",
      via: "webhook",
      attempt: 2,
      outcome: "accepted",
      startedAt: AGENT.createdAt,
      httpCode: 200,
    };
    agents.workExecutions.mockResolvedValue({
      items: [
        {
          id: "act",
          title: "Criar negócio",
          status: "executed",
          createdAt: AGENT.createdAt,
        },
      ],
      nextCursor: null,
    });
    agents.workAttempts
      .mockResolvedValueOnce({ items: [attempt], nextCursor: "page2" })
      .mockResolvedValueOnce({
        items: [
          {
            ...attempt,
            id: "try1",
            attempt: 1,
            outcome: "retry",
            httpCode: 503,
          },
        ],
        nextCursor: null,
      });
    await openTab("Fila");
    expect(await screen.findByText("Aceito pelo webhook")).toBeVisible();
    expect(agents.workAttempts).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "Ver detalhes" }));
    expect(await screen.findByText(/Parte dos eventos expirou/)).toBeVisible();
    expect(screen.getByText(/#100/)).toBeVisible();
    await userEvent.click(screen.getByRole("tab", { name: "Execuções" }));
    expect(
      await screen.findByRole("link", { name: "Criar negócio" }),
    ).toHaveAttribute("href", "/ai-actions?tab=history&action=act");
    await userEvent.click(screen.getByRole("tab", { name: "Tentativas" }));
    expect(await screen.findByText("HTTP 200")).toBeVisible();
    await userEvent.click(
      screen.getByRole("button", { name: "Carregar mais" }),
    );
    expect(await screen.findByText("HTTP 503")).toBeVisible();
    expect(agents.workAttempts).toHaveBeenLastCalledWith(
      "a1",
      "w",
      "page2",
      expect.anything(),
    );
  });

  it("shows where each item stands, and sends again what stopped", async () => {
    agents.listWorks.mockResolvedValueOnce({
      items: [
        makeAgentWork({ id: "w1", status: "held", error: "loop" }),
        makeAgentWork({
          id: "w2",
          subject: { type: "chat", id: "c1", label: "Bia" },
          status: "failed",
          events: [
            { id: "e1", type: "chat.assigned", occurredAt: AGENT.createdAt },
          ],
          eventTypes: ["chat.assigned"],
          eventCount: 3,
          attempts: 6,
          error: "timeout",
          finishedAt: AGENT.createdAt,
          canResend: true,
        }),
      ],
      nextCursor: "next",
    });
    agents.listWorks.mockResolvedValue({
      items: [
        makeAgentWork({
          id: "w3",
          subject: { type: "batch", id: "b1", label: null },
          status: "done",
          summary: "Respondi todos",
          actions: [
            { id: "ac1", title: "Enviar mensagem", status: "executed" },
            { id: "ac2", title: "Mover negócio", status: "pending" },
          ],
          finishedAt: AGENT.createdAt,
        }),
      ],
      nextCursor: null,
    });
    await openTab("Fila");

    const held = (await screen.findByText("Negócio · Odonto Prime")).closest(
      "li",
    ) as HTMLElement;
    expect(within(held).getByText("Segurado")).toBeInTheDocument();
    expect(held).toHaveTextContent("evitar um ciclo entre agentes");
    expect(
      within(held).queryByRole("button", { name: "Reenviar" }),
    ).not.toBeInTheDocument();
    expect(
      within(held).getByRole("button", { name: "Copiar ID do trabalho" }),
    ).toBeInTheDocument();
    const failed = screen
      .getByText("Conversa · Bia")
      .closest("li") as HTMLElement;
    expect(failed).toHaveTextContent(
      "Conversa mudou de responsável · 3 eventos",
    );
    expect(failed).toHaveTextContent("6 tentativas · o destino demorou demais");

    await userEvent.click(
      screen.getByRole("button", { name: "Carregar mais" }),
    );
    expect(
      await screen.findByText("O agente disse: Respondi todos"),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        "O que ele fez: Enviar mensagem (Executada) · Mover negócio (Aguardando)",
      ),
    ).toBeInTheDocument();
    expect(agents.listWorks).toHaveBeenLastCalledWith(
      "a1",
      "next",
      expect.anything(),
    );

    await userEvent.click(
      within(failed).getByRole("button", { name: "Reenviar" }),
    );
    expect(agents.resendWork).toHaveBeenCalledWith("a1", "w2");
  });

  it("shows the first failed attempt while the webhook waits to retry", async () => {
    agents.listWorks.mockResolvedValue({
      items: [
        makeAgentWork({
          status: "queued",
          attempts: 1,
          error: "timeout",
          dueAt: new Date(Date.now() + 60000).toISOString(),
        }),
      ],
      nextCursor: null,
    });
    await openTab("Fila");
    expect(await screen.findByText(/Próxima verificação/)).toHaveTextContent(
      "1 tentativa · o destino demorou demais",
    );
    expect(
      screen.queryByRole("button", { name: "Reenviar" }),
    ).not.toBeInTheDocument();
  });

  it("pauses only after saying what is lost, and is back in one click", async () => {
    await openTab("Fila");
    expect(await screen.findByText("Nada na fila ainda")).toBeInTheDocument();
    const paused = {
      ...AGENT,
      queuePaused: { at: AGENT.createdAt, reason: "manual" as const },
    };
    agents.update.mockResolvedValue({ agent: paused });
    agents.list.mockResolvedValue([paused]);
    await userEvent.click(screen.getByRole("button", { name: "Pausar fila" }));
    const confirm = await screen.findByRole("alertdialog", {
      name: "Pausar a fila?",
    });
    expect(confirm).toHaveTextContent("O que está esperando é descartado");
    expect(agents.update).not.toHaveBeenCalled();
    // The dialog over the dialog takes the pointer a frame after it opens.
    await waitFor(() =>
      userEvent.click(
        within(confirm).getByRole("button", { name: "Pausar fila" }),
      ),
    );
    expect(agents.update).toHaveBeenCalledWith("a1", { queuePaused: true });

    await userEvent.click(
      await screen.findByRole("button", { name: "Retomar" }),
    );
    await waitFor(() =>
      expect(agents.update).toHaveBeenLastCalledWith("a1", {
        queuePaused: false,
      }),
    );
  });

  it("says why Pingo paused it", async () => {
    await openTab(
      "Fila",
      makeAgent({ queuePaused: { at: AGENT.createdAt, reason: "gone" } }),
    );
    expect(
      await screen.findByText(/respondeu que não existe mais/),
    ).toBeInTheDocument();
  });
});
