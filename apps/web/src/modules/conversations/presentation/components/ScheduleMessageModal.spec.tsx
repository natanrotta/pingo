import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, screen, waitFor } from "@testing-library/react";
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

const { ScheduleMessageModal } = await import("./ScheduleMessageModal");

// 09:00 in São Paulo.
const NOW = new Date("2026-12-12T12:00:00.000Z");
const scheduled: ScheduledMessage = {
  id: "s1",
  chatId: "c1",
  deviceId: "d1",
  author: { type: "user", id: "u1", name: "Bia" },
  cancelOnReply: false,
  body: "Bom dia!",
  scheduledAt: "2026-12-13T12:00:00.000Z",
  status: "SCHEDULED",
  messageId: null,
  error: null,
  createdAt: "2026-12-12T10:00:00.000Z",
};

type Props = Parameters<typeof ScheduleMessageModal>[0];
const renderModal = (overrides: Partial<Props> = {}) => {
  const onClose = vi.fn();
  const onScheduled = vi.fn();
  renderWithProviders(
    <ScheduleMessageModal
      isOpen
      onClose={onClose}
      chatId="c1"
      maxLength={4096}
      onScheduled={onScheduled}
      {...overrides}
    />,
  );
  return { onClose, onScheduled };
};

const body = () => screen.getByRole("textbox", { name: "Mensagem" });
const date = () => screen.getByLabelText("Data");
const time = () => screen.getByLabelText("Hora");
const type = (element: HTMLElement, value: string) =>
  fireEvent.change(element, { target: { value } });
const press = (name: string) =>
  fireEvent.click(screen.getByRole("button", { name }));

beforeEach(() => {
  vi.resetAllMocks();
  vi.useFakeTimers({ now: NOW, shouldAdvanceTime: true });
});
afterEach(() => {
  vi.useRealTimers();
});

describe("ScheduleMessageModal", () => {
  it("starts from the composer's draft and a suggested time", () => {
    renderModal({ initialBody: "Segue o orçamento" });
    expect(screen.getByText("Agendar mensagem")).toBeInTheDocument();
    expect(body()).toHaveValue("Segue o orçamento");
    expect(date()).toHaveValue("2026-12-12");
    expect(time()).toHaveValue("11:00");
  });

  it("schedules the text for the date and time, in São Paulo's time, and tells the composer", async () => {
    scheduledMessages.create.mockResolvedValue(scheduled);
    const { onClose, onScheduled } = renderModal({ initialBody: "  oi  " });
    type(date(), "2026-12-15");
    type(time(), "09:30");
    press("Agendar");

    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(scheduledMessages.create).toHaveBeenCalledWith("c1", {
      body: "oi",
      scheduledAt: "2026-12-15T12:30:00.000Z",
      cancelOnReply: false,
    });
    expect(onScheduled).toHaveBeenCalledOnce();
    expect(toaster.create).toHaveBeenCalledWith(
      expect.objectContaining({ title: "Mensagem agendada" }),
    );
  });

  it("schedules one that the person's answer calls off", async () => {
    scheduledMessages.create.mockResolvedValue(scheduled);
    renderModal({ initialBody: "oi" });
    await userEvent.click(
      screen.getByRole("checkbox", {
        name: "Cancelar se a pessoa responder antes",
      }),
    );
    press("Agendar");
    await waitFor(() =>
      expect(scheduledMessages.create).toHaveBeenCalledWith(
        "c1",
        expect.objectContaining({ cancelOnReply: true }),
      ),
    );
  });

  it("asks for a text", () => {
    renderModal();
    press("Agendar");
    expect(screen.getByText("Escreva a mensagem.")).toBeInTheDocument();
    expect(scheduledMessages.create).not.toHaveBeenCalled();
  });

  it.each([
    ["2026-12-12", "09:03", "Agende para daqui a pelo menos 5 minutos."],
    ["2027-06-01", "09:00", "Agende para no máximo 90 dias a partir de hoje."],
    ["", "09:00", "Informe a data e a hora."],
  ])("refuses %s %s: %s", (day, hour, message) => {
    renderModal({ initialBody: "oi" });
    type(date(), day);
    type(time(), hour);
    press("Agendar");
    expect(screen.getByRole("alert")).toHaveTextContent(message);
    expect(scheduledMessages.create).not.toHaveBeenCalled();
  });

  it("stays open with what was written when the API refuses", async () => {
    scheduledMessages.create.mockRejectedValue(new Error("limite"));
    const { onClose, onScheduled } = renderModal({ initialBody: "oi" });
    press("Agendar");
    await waitFor(() => expect(toaster.create).toHaveBeenCalled());
    expect(onClose).not.toHaveBeenCalled();
    expect(onScheduled).not.toHaveBeenCalled();
    expect(body()).toHaveValue("oi");
  });

  it("edits a scheduled message from its own text and time", async () => {
    scheduledMessages.update.mockResolvedValue(scheduled);
    const { onClose, onScheduled } = renderModal({
      editing: scheduled,
      initialBody: "rascunho",
    });
    expect(screen.getByText("Editar mensagem agendada")).toBeInTheDocument();
    expect(body()).toHaveValue("Bom dia!");
    expect(date()).toHaveValue("2026-12-13");
    expect(time()).toHaveValue("09:00");

    type(body(), "Boa tarde!");
    press("Salvar");
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(scheduledMessages.update).toHaveBeenCalledWith("s1", {
      body: "Boa tarde!",
      scheduledAt: "2026-12-13T12:00:00.000Z",
      cancelOnReply: false,
    });
    expect(onScheduled).not.toHaveBeenCalled();
  });

  it("lets the text of one about to go change without moving its time", async () => {
    const soon = { ...scheduled, scheduledAt: "2026-12-12T12:02:00.000Z" };
    scheduledMessages.update.mockResolvedValue(soon);
    const { onClose } = renderModal({ editing: soon });
    type(body(), "Última versão");
    press("Salvar");
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(scheduledMessages.update).toHaveBeenCalledWith("s1", {
      body: "Última versão",
      scheduledAt: "2026-12-12T12:02:00.000Z",
      cancelOnReply: false,
    });
  });

  it("gives one that failed a new time to start from", () => {
    renderModal({
      editing: {
        ...scheduled,
        status: "FAILED",
        scheduledAt: "2026-12-12T09:00:00.000Z",
        error: { code: "WINDOW_CLOSED", message: "A janela fechou" },
      },
    });
    expect(date()).toHaveValue("2026-12-12");
    expect(time()).toHaveValue("11:00");
  });
});
