import { beforeEach, describe, expect, it, vi } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useLocation } from "react-router-dom";
import { AppError } from "@/core/errors/AppError";
import { makeAiAction, makeAiActionDetail } from "@/test/factories";
import { renderWithProviders } from "@/test/render";

const repositories = vi.hoisted(() => ({
  agents: { list: vi.fn() },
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

const toasts = vi.hoisted(() => ({ create: vi.fn(), isVisible: vi.fn() }));
vi.mock("@/components/ui/toaster", () => ({
  toaster: toasts,
  Toaster: () => null,
}));

const { AiActionsPage } = await import("./AiActionsPage");

const { agents, aiActions } = repositories;

const APPROVAL = makeAiAction({
  id: "ac1",
  title: "Marcar Odonto Prime como perdido",
  target: { type: "deal", label: "Inbound › Proposta" },
  dealId: "d1",
  pipelineId: "p1",
});

function Search() {
  return <output data-cy="search">{useLocation().search}</output>;
}
const search = () =>
  document.querySelector('[data-cy="search"]')?.textContent ?? "";

const renderAt = (path: string) =>
  renderWithProviders(
    <>
      <AiActionsPage />
      <Search />
    </>,
    { initialEntries: [path] },
  );

beforeEach(() => {
  vi.resetAllMocks();
  agents.list.mockResolvedValue([]);
  aiActions.summary.mockResolvedValue({ pending: 0 });
  aiActions.list.mockResolvedValue({ items: [], nextCursor: null });
  aiActions.getById.mockResolvedValue(makeAiActionDetail(APPROVAL));
});

describe("AiActionsPage: the action of the link", () => {
  it("opens the action of the URL over the tab of the URL", async () => {
    renderAt("/ai-actions?tab=history&action=ac1");

    const dialog = await screen.findByRole("dialog", {
      name: APPROVAL.title,
    });
    await within(dialog).findByText("Andamento");
    expect(aiActions.getById).toHaveBeenCalledWith("ac1", expect.anything());
    expect(
      screen.getByRole("tab", { name: "Histórico", hidden: true }),
    ).toHaveAttribute("aria-selected", "true");
  });

  it("says what woke the agent, when it acted for a work of its queue", async () => {
    aiActions.getById.mockResolvedValue(
      makeAiActionDetail({
        ...APPROVAL,
        workId: "w1",
        work: {
          id: "w1",
          subject: { type: "chat", id: "c1", label: "Bia" },
          events: [
            {
              id: "e1",
              type: "chat.assigned",
              occurredAt: "2026-01-01T00:00:00.000Z",
            },
          ],
          eventTypes: ["chat.assigned"],
          eventCount: 3,
        },
      }),
    );
    renderAt("/ai-actions?action=ac1");
    const dialog = await screen.findByRole("dialog", { name: APPROVAL.title });

    expect(
      await within(dialog).findByText("O que acordou o agente"),
    ).toBeInTheDocument();
    expect(dialog).toHaveTextContent("Conversa · Bia");
    expect(dialog).toHaveTextContent(
      "Conversa mudou de responsável · mais 2 eventos",
    );
  });

  it("puts the action in the URL when a line opens it, and takes it out when it closes", async () => {
    aiActions.list.mockResolvedValue({ items: [APPROVAL], nextCursor: null });
    renderAt("/ai-actions?tab=history");
    await screen.findByRole("table");
    expect(search()).toBe("?tab=history");

    await userEvent.click(screen.getByText(APPROVAL.title));
    const dialog = await screen.findByRole("dialog", {
      name: APPROVAL.title,
    });
    expect(search()).toBe("?tab=history&action=ac1");

    await userEvent.click(
      within(dialog).getByRole("button", { name: "Fechar" }),
    );
    await waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
    );
    expect(search()).toBe("?tab=history");
  });

  it("takes the action out of the URL once it is answered from the modal", async () => {
    aiActions.approve.mockResolvedValue(
      makeAiActionDetail({ ...APPROVAL, status: "approved" }),
    );
    renderAt("/ai-actions?action=ac1");
    const dialog = await screen.findByRole("dialog", {
      name: APPROVAL.title,
    });

    await userEvent.click(
      within(dialog).getByRole("button", { name: "Aprovar" }),
    );

    await waitFor(() => expect(aiActions.approve).toHaveBeenCalledWith("ac1"));
    await waitFor(() => expect(search()).toBe(""));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("says so and leaves the URL when the action of the link does not exist", async () => {
    aiActions.getById.mockRejectedValue(
      new AppError("Ação não encontrada", "AI_ACTION_NOT_FOUND", 404),
    );
    renderAt("/ai-actions?tab=history&action=gone");

    await waitFor(() => expect(search()).toBe("?tab=history"));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(toasts.create).toHaveBeenCalledWith(
      expect.objectContaining({
        type: "error",
        description: "Ação não encontrada",
      }),
    );
    expect(toasts.create).toHaveBeenCalledTimes(1);
  });
});

vi.mock("@/modules/auth", () => ({
  useAuth: () => ({
    user: { active: { role: "ADMIN", features: ["CONTACTS"] } },
  }),
}));
