import { beforeEach, describe, expect, it, vi } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "@/test/render";
import type { ScheduledMessage } from "@/modules/conversations/domain/entities/ScheduledMessage";

const scheduledMessages = vi.hoisted(() => ({
  list: vi.fn(),
  create: vi.fn(),
  update: vi.fn(),
  cancel: vi.fn(),
}));
vi.mock("@/core/di/repositories", () => ({
  repositories: { scheduledMessages },
}));
const toaster = vi.hoisted(() => ({ create: vi.fn(), isVisible: vi.fn() }));
vi.mock("@/components/ui/toaster", () => ({ toaster }));

const { ScheduledMessagesStrip } = await import("./ScheduledMessagesStrip");

const make = (overrides: Partial<ScheduledMessage> = {}): ScheduledMessage => ({
  id: "s1",
  chatId: "c1",
  deviceId: "d1",
  author: { type: "user", id: "u1", name: "Bia" },
  cancelOnReply: false,
  body: "Bom dia!",
  // 09:00 of 12/12 in São Paulo.
  scheduledAt: "2099-12-12T12:00:00.000Z",
  status: "SCHEDULED",
  messageId: null,
  error: null,
  createdAt: "2026-12-01T10:00:00.000Z",
  ...overrides,
});
const failed = make({
  id: "f1",
  body: "Seu pedido saiu",
  status: "FAILED",
  scheduledAt: "2026-12-01T12:00:00.000Z",
  error: { code: "WINDOW_CLOSED", message: "A janela de 24 h fechou" },
});

const renderStrip = (isDisabled = false) =>
  renderWithProviders(
    <ScheduledMessagesStrip
      chatId="c1"
      maxLength={4096}
      isDisabled={isDisabled}
    />,
  );
const toggle = () => screen.findByRole("button", { name: /agendada|enviada/ });

beforeEach(() => {
  vi.resetAllMocks();
  scheduledMessages.list.mockResolvedValue([make()]);
});

describe("ScheduledMessagesStrip", () => {
  it("draws nothing for a chat with nothing scheduled", async () => {
    scheduledMessages.list.mockResolvedValue([]);
    const { container } = renderStrip();
    await waitFor(() => expect(scheduledMessages.list).toHaveBeenCalled());
    expect(
      container.querySelector('[data-cy="scheduled-messages"]'),
    ).toBeNull();
  });

  it("says how many wait and when the next goes, closed at first", async () => {
    scheduledMessages.list.mockResolvedValue([
      make(),
      make({ id: "s2", scheduledAt: "2099-12-13T12:00:00.000Z" }),
    ]);
    renderStrip();
    const button = await toggle();
    expect(button).toHaveTextContent("2 mensagens agendadas · 12/12 às 09:00");
    expect(button).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("list")).not.toBeInTheDocument();
  });

  it("opens the list, with why a failed one was not sent", async () => {
    scheduledMessages.list.mockResolvedValue([failed, make()]);
    renderStrip();
    const button = await toggle();
    expect(button).toHaveTextContent("1 mensagem agendada · 12/12 às 09:00");
    expect(button).toHaveTextContent("1 não enviada");

    await userEvent.click(button);
    const items = within(
      screen.getByRole("list", { name: "Mensagens agendadas" }),
    ).getAllByRole("listitem");
    expect(items).toHaveLength(2);
    expect(items[0]).toHaveTextContent("Não enviada · era para 01/12 às 09:00");
    expect(items[0]).toHaveTextContent("Seu pedido saiu");
    expect(items[0]).toHaveTextContent("A janela de 24 h fechou");
    expect(items[1]).toHaveTextContent("12/12 às 09:00");
    expect(items[1]).toHaveTextContent("Bom dia!");
  });

  it("edits one in the same modal that schedules", async () => {
    scheduledMessages.update.mockResolvedValue(make({ body: "Boa tarde!" }));
    renderStrip();
    await userEvent.click(await toggle());
    await userEvent.click(
      screen.getByRole("button", { name: "Editar mensagem agendada" }),
    );
    const field = await screen.findByRole("textbox", { name: "Mensagem" });
    expect(field).toHaveValue("Bom dia!");
    await userEvent.clear(field);
    await userEvent.type(field, "Boa tarde!");
    await userEvent.click(screen.getByRole("button", { name: "Salvar" }));
    await waitFor(() =>
      expect(scheduledMessages.update).toHaveBeenCalledWith("s1", {
        body: "Boa tarde!",
        scheduledAt: "2099-12-12T12:00:00.000Z",
        cancelOnReply: false,
      }),
    );
  });

  it("shows what an agent scheduled as the agent's, to cancel and not to edit", async () => {
    scheduledMessages.list.mockResolvedValue([
      make({
        author: { type: "agent", id: "g1", name: "SDR", color: 2 },
        cancelOnReply: true,
      }),
    ]);
    renderStrip();
    await userEvent.click(await toggle());
    const item = within(screen.getByRole("listitem"));
    expect(item.getByText("SDR")).toBeInTheDocument();
    expect(
      item.getByText("Cancela se a pessoa responder antes"),
    ).toBeInTheDocument();
    expect(item.queryByRole("button", { name: /Editar/ })).toBeNull();
    expect(
      item.getByRole("button", { name: "Cancelar agendamento" }),
    ).toBeEnabled();
  });

  it("cancels one only after it is confirmed", async () => {
    scheduledMessages.cancel.mockResolvedValue(undefined);
    renderStrip();
    await userEvent.click(await toggle());
    await userEvent.click(
      screen.getByRole("button", { name: "Cancelar agendamento" }),
    );
    const dialog = await screen.findByRole("alertdialog");
    expect(dialog).toHaveTextContent("Cancelar o agendamento?");
    expect(scheduledMessages.cancel).not.toHaveBeenCalled();

    scheduledMessages.list.mockResolvedValue([]);
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Cancelar agendamento" }),
    );
    await waitFor(() =>
      expect(scheduledMessages.cancel).toHaveBeenCalledWith("s1"),
    );
    await waitFor(() =>
      expect(toaster.create).toHaveBeenCalledWith(
        expect.objectContaining({ title: "Agendamento cancelado" }),
      ),
    );
  });

  it("offers to reschedule one that failed", async () => {
    scheduledMessages.list.mockResolvedValue([failed]);
    renderStrip();
    await userEvent.click(await toggle());
    expect(
      screen.getByRole("button", { name: "Reagendar mensagem" }),
    ).toBeEnabled();
  });

  it("only reads the list while the composer is blocked", async () => {
    renderStrip(true);
    await userEvent.click(await toggle());
    expect(
      screen.getByRole("button", { name: "Editar mensagem agendada" }),
    ).toBeDisabled();
    expect(
      screen.getByRole("button", { name: "Cancelar agendamento" }),
    ).toBeDisabled();
  });
});
