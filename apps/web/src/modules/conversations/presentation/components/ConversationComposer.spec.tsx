import { beforeEach, describe, expect, it, vi } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {
  makeChat,
  makeInstagramDevice,
  makeOfficialDevice,
  makeWhatsAppDevice,
} from "@/test/factories";
import { renderWithProviders } from "@/test/render";
import type { MessagingWindow } from "@/modules/conversations/presentation/hooks/useMessagingWindow";

const repositories = vi.hoisted(() => ({
  instagram: { reply: vi.fn() },
  messaging: { uploadMedia: vi.fn() },
  scheduledMessages: { list: vi.fn(), create: vi.fn() },
}));
vi.mock("@/core/di/repositories", () => ({ repositories }));

const { ConversationComposer } = await import("./ConversationComposer");

const OPEN: MessagingWindow = {
  state: "open",
  band: "open",
  minutesLeft: 600,
  fraction: 0.4,
};
const CLOSED: MessagingWindow = {
  state: "closed",
  band: "closed",
  minutesLeft: 0,
  fraction: 0,
};

type Props = Parameters<typeof ConversationComposer>[0];

const renderComposer = (overrides: Partial<Props> = {}) => {
  const onSend = vi.fn();
  renderWithProviders(
    <ConversationComposer
      chat={makeChat()}
      device={makeWhatsAppDevice()}
      messagingWindow={OPEN}
      onSend={onSend}
      {...overrides}
    />,
  );
  return { onSend };
};

const field = () => screen.getByRole("textbox", { name: "Mensagem" });

beforeEach(() => {
  vi.resetAllMocks();
  repositories.scheduledMessages.list.mockResolvedValue([]);
});

describe("ConversationComposer", () => {
  it("sends on Enter, and Shift+Enter only breaks the line", async () => {
    const { onSend } = renderComposer();
    await userEvent.type(field(), "oi{Shift>}{Enter}{/Shift}tudo bem");
    expect(onSend).not.toHaveBeenCalled();
    expect(field()).toHaveValue("oi\ntudo bem");

    await userEvent.type(field(), "{Enter}");
    expect(onSend).toHaveBeenCalledWith(
      { kind: "channel", message: { type: "text", text: "oi\ntudo bem" } },
      { type: "text", content: { text: "oi\ntudo bem" } },
      null,
    );
    expect(field()).toHaveValue("");
  });

  it("sends nothing that is only spaces", async () => {
    const { onSend } = renderComposer();
    await userEvent.type(field(), "   {Enter}");
    expect(onSend).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Enviar" })).toBeDisabled();
  });

  it("schedules what is written, and drops the draft once it is scheduled", async () => {
    repositories.scheduledMessages.create.mockResolvedValue({ id: "s1" });
    const { onSend } = renderComposer();
    await userEvent.type(field(), "Bom dia!");
    await userEvent.click(
      screen.getByRole("button", { name: "Agendar mensagem" }),
    );
    const dialog = await screen.findByRole("dialog");
    expect(
      within(dialog).getByRole("textbox", { name: "Mensagem" }),
    ).toHaveValue("Bom dia!");

    await userEvent.click(
      within(dialog).getByRole("button", { name: "Agendar" }),
    );
    await waitFor(() =>
      expect(repositories.scheduledMessages.create).toHaveBeenCalledWith(
        makeChat().id,
        {
          body: "Bom dia!",
          scheduledAt: expect.any(String),
          cancelOnReply: false,
        },
      ),
    );
    await waitFor(() => expect(field()).toHaveValue(""));
    expect(onSend).not.toHaveBeenCalled();
  });

  it("keeps the draft when the schedule is given up", async () => {
    renderComposer();
    await userEvent.type(field(), "Bom dia!");
    await userEvent.click(
      screen.getByRole("button", { name: "Agendar mensagem" }),
    );
    const dialog = await screen.findByRole("dialog");
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Cancelar" }),
    );
    await waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
    );
    expect(field()).toHaveValue("Bom dia!");
    expect(repositories.scheduledMessages.create).not.toHaveBeenCalled();
  });

  it("lists what the chat has scheduled above the composer", async () => {
    repositories.scheduledMessages.list.mockResolvedValue([
      {
        id: "s1",
        chatId: makeChat().id,
        deviceId: "d1",
        body: "Bom dia!",
        scheduledAt: "2099-12-12T12:00:00.000Z",
        status: "SCHEDULED",
        messageId: null,
        error: null,
        createdAt: "2026-12-01T10:00:00.000Z",
      },
    ]);
    renderComposer();
    expect(
      await screen.findByRole("button", {
        name: /1 mensagem agendada · 12\/12 às 09:00/,
      }),
    ).toBeInTheDocument();
  });

  it("does not schedule while the number cannot send", () => {
    renderComposer({ device: makeWhatsAppDevice({ status: "LOGGED_OUT" }) });
    expect(
      screen.getByRole("button", { name: "Agendar mensagem" }),
    ).toBeDisabled();
  });

  it("offers models only on an official number", () => {
    renderComposer();
    expect(
      screen.queryByRole("button", { name: "Modelos" }),
    ).not.toBeInTheDocument();
  });

  it("offers models on an official number, and only a model once its window closed", () => {
    renderComposer({ device: makeOfficialDevice(), messagingWindow: CLOSED });
    expect(
      screen.getByText(
        "A janela de 24 h fechou. Envie um modelo para retomar.",
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Escolher modelo" }),
    ).toBeInTheDocument();
    // Retargeted on purpose (E23 review): the composer stays, disabled under
    // the bar, so a draft outlives the closed window.
    expect(field()).toBeDisabled();
  });

  it("keeps the draft under the closed window's bar, and gives it back when the window opens", async () => {
    const props = {
      chat: makeChat({ type: "WHATSAPP_OFFICIAL" }),
      device: makeOfficialDevice(),
      onSend: () => undefined,
    };
    const { rerender } = renderWithProviders(
      <ConversationComposer {...props} messagingWindow={OPEN} />,
    );
    await userEvent.type(field(), "Segue o orçamento");

    rerender(<ConversationComposer {...props} messagingWindow={CLOSED} />);
    expect(screen.getByRole("status")).toHaveTextContent(
      "A janela de 24 h fechou",
    );
    expect(field()).toBeDisabled();
    expect(field()).toHaveValue("Segue o orçamento");

    rerender(<ConversationComposer {...props} messagingWindow={OPEN} />);
    expect(field()).toBeEnabled();
    expect(field()).toHaveValue("Segue o orçamento");
  });

  it("says why a number that cannot send now does not send", () => {
    renderComposer({
      device: makeWhatsAppDevice({ status: "LOGGED_OUT" }),
    });
    expect(
      screen.getByText(/Este número não pode enviar agora/),
    ).toBeInTheDocument();
    expect(field()).toBeDisabled();
  });

  it("writes an Instagram chat in the Direct while its window is open, with no way to answer a comment here", async () => {
    const { onSend } = renderComposer({
      chat: makeChat({ type: "INSTAGRAM" }),
      device: makeInstagramDevice(),
    });
    expect(field()).toHaveAttribute("placeholder", "Enviar mensagem no Direct");
    expect(screen.queryByRole("radio", { name: /Em público/ })).toBeNull();
    await userEvent.type(field(), "Oi{Enter}");
    await waitFor(() => expect(onSend).toHaveBeenCalledTimes(1));
    expect(repositories.instagram.reply).not.toHaveBeenCalled();
  });

  it("closes an Instagram chat once its window closed", () => {
    renderComposer({
      chat: makeChat({
        type: "INSTAGRAM",
        lastInboundAt: "2026-01-01T12:00:00Z",
      }),
      device: makeInstagramDevice(),
      messagingWindow: CLOSED,
    });
    expect(screen.getByText(/A janela de 24 h fechou/)).toBeInTheDocument();
    expect(field()).toBeDisabled();
  });

  it("closes an Instagram chat that only has comments and mentions", () => {
    renderComposer({
      chat: makeChat({
        type: "INSTAGRAM",
        lastInboundAt: null,
        hasPostMessages: true,
      }),
      device: makeInstagramDevice(),
      messagingWindow: { ...CLOSED, state: "never" },
    });
    expect(
      screen.getByText(/só tem comentários e menções/),
    ).toBeInTheDocument();
  });

  it("waits for the Direct in an Instagram chat with only our messages", () => {
    renderComposer({
      chat: makeChat({
        type: "INSTAGRAM",
        lastInboundAt: null,
        hasPostMessages: false,
      }),
      device: makeInstagramDevice(),
      messagingWindow: { ...CLOSED, state: "never" },
    });
    expect(
      screen.getByText(/ainda não escreveu no Direct/),
    ).toBeInTheDocument();
    expect(screen.queryByText(/só tem comentários e menções/)).toBeNull();
    expect(field()).toBeDisabled();
  });

  describe("answering a message", () => {
    const QUOTE = {
      messageId: "m1",
      waMessageId: "WA1",
      author: "Ana",
      text: "Qual o preço?",
      fromMe: false,
    };

    it("shows who is answered, and the first message sent quotes it", async () => {
      const onQuoteClear = vi.fn();
      const { onSend } = renderComposer({ quote: QUOTE, onQuoteClear });
      const chip = screen.getByText("Respondendo a Ana");
      expect(chip).toBeInTheDocument();
      expect(screen.getByText("Qual o preço?")).toBeInTheDocument();

      await userEvent.type(field(), "R$ 10{Enter}");
      expect(onSend).toHaveBeenCalledWith(
        {
          kind: "channel",
          message: { type: "text", text: "R$ 10" },
          replyToMessageId: "m1",
        },
        { type: "text", content: { text: "R$ 10", quotedWaMessageId: "WA1" } },
        null,
      );
      expect(onQuoteClear).toHaveBeenCalledTimes(1);
    });

    it("is cancelled by its button or by Esc in the field", async () => {
      const onQuoteClear = vi.fn();
      renderComposer({ quote: { ...QUOTE, fromMe: true }, onQuoteClear });
      expect(screen.getByText("Respondendo a você")).toBeInTheDocument();
      await userEvent.click(
        screen.getByRole("button", { name: "Cancelar resposta" }),
      );
      expect(onQuoteClear).toHaveBeenCalledTimes(1);
      // The chip is gone: the focus goes back to the field.
      expect(field()).toHaveFocus();

      await userEvent.type(field(), "oi{Escape}");
      expect(onQuoteClear).toHaveBeenCalledTimes(2);
      expect(field()).toHaveValue("oi");
    });
  });
});
