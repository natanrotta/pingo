import { mockLoggerProvider } from "@test/mocks";
import type { SendChannelMessageUseCase } from "@modules/conversations/application/use-case/channel-messages/send-channel-message.use-case";
import { chatIdOf } from "@modules/conversations/test/chat.factory";
import { InMemoryConversationsRepository } from "@modules/conversations/test/in-memory-conversations.repository";
import { InMemoryScheduledMessagesRepository } from "@modules/conversations/test/in-memory-scheduled-messages.repository";
import { BadRequestError, NotFoundError } from "@shared/error";
import { ErrorCodes } from "@shared/error/error-codes";
import { SendScheduledMessageUseCase } from "./send-scheduled-message.use-case";

const AT = new Date("2026-12-08T12:00:00.000Z");
const NOW = new Date("2026-12-08T12:00:02.000Z");
const CHAT = chatIdOf("ana@lid");

describe("SendScheduledMessageUseCase", () => {
  let scheduled: InMemoryScheduledMessagesRepository;
  let conversations: InMemoryConversationsRepository;
  let send: ReturnType<typeof vi.fn>;
  let logger: ReturnType<typeof mockLoggerProvider>;
  let sut: SendScheduledMessageUseCase;

  const add = (
    overrides: Parameters<InMemoryScheduledMessagesRepository["add"]>[0] = {},
  ) =>
    scheduled.add({
      id: "s1",
      chatId: CHAT,
      deviceId: "device-9",
      createdByUserId: "user-7",
      scheduledAt: AT,
      ...overrides,
    });

  beforeEach(() => {
    scheduled = new InMemoryScheduledMessagesRepository();
    conversations = new InMemoryConversationsRepository();
    conversations.addChat({ deviceId: "device-9", jid: "ana@lid" });
    send = vi.fn().mockResolvedValue({ messageId: "m1", status: "PENDING" });
    logger = mockLoggerProvider();
    sut = new SendScheduledMessageUseCase(
      scheduled,
      conversations,
      { execute: send } as unknown as SendChannelMessageUseCase,
      logger,
    );
  });

  it("sends it as the dashboard does, as who scheduled it, and keeps the message it became", async () => {
    add();
    await expect(sut.execute("s1", AT, NOW)).resolves.toBeNull();
    expect(send).toHaveBeenCalledExactlyOnceWith({
      accountId: "account-1",
      deviceId: "device-9",
      to: { chatId: CHAT },
      message: { type: "text", text: "Bom dia!" },
      idempotencyKey: `scheduled:s1:${AT.getTime()}`,
      source: "dashboard",
      allowedRecipients: [],
      recipientRule: "anyone",
      allowMediaUrls: false,
      userId: "user-7",
    });
    expect(scheduled.read("s1")).toMatchObject({
      status: "SENT",
      messageId: "m1",
      error: null,
      claimedAt: null,
    });
  });

  it("takes the message before it sends, so nothing changes it meanwhile", async () => {
    add();
    send.mockImplementation(async () => {
      expect(scheduled.read("s1")).toMatchObject({
        status: "SCHEDULED",
        claimedAt: NOW,
      });
      expect(await scheduled.cancel("account-1", "s1", NOW)).toBe(false);
      return { messageId: "m1", status: "PENDING" };
    });
    await sut.execute("s1", AT, NOW);
    expect(scheduled.read("s1")).toMatchObject({ status: "SENT" });
  });

  it("does not send twice: the second job finds it sent", async () => {
    add();
    await sut.execute("s1", AT, NOW);
    await expect(sut.execute("s1", AT, NOW)).resolves.toBeNull();
    expect(send).toHaveBeenCalledTimes(1);
  });

  it("waits out another job that is sending it, and says when to look again", async () => {
    const claimedAt = new Date(NOW.getTime() - 30_000);
    add({ claimedAt });
    await expect(sut.execute("s1", AT, NOW)).resolves.toEqual(
      new Date(claimedAt.getTime() + 120_000),
    );
    expect(send).not.toHaveBeenCalled();
  });

  it("takes over a send whose job was lost, with the same key", async () => {
    add({ claimedAt: new Date(NOW.getTime() - 120_000) });
    await sut.execute("s1", AT, NOW);
    expect(send).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        idempotencyKey: `scheduled:s1:${AT.getTime()}`,
      }),
    );
    expect(scheduled.read("s1")).toMatchObject({ status: "SENT" });
  });

  it.each([
    [
      "moved to another time",
      { scheduledAt: new Date("2026-12-09T12:00:00Z") },
    ],
    ["canceled", { status: "CANCELED" }],
    ["failed", { status: "FAILED", error: "WINDOW_CLOSED" }],
  ] as const)("does nothing for one that was %s", async (_, state) => {
    add(state);
    await expect(sut.execute("s1", AT, NOW)).resolves.toBeNull();
    expect(send).not.toHaveBeenCalled();
    expect(scheduled.read("s1")).toMatchObject({ claimedAt: null });
  });

  it("does nothing for one that does not exist", async () => {
    await expect(sut.execute("missing", AT, NOW)).resolves.toBeNull();
    expect(send).not.toHaveBeenCalled();
  });

  it("keeps the code of what refused the send, and never tries again", async () => {
    add();
    send.mockRejectedValue(
      new BadRequestError("closed", undefined, ErrorCodes.WINDOW_CLOSED),
    );
    await expect(sut.execute("s1", AT, NOW)).resolves.toBeNull();
    expect(scheduled.read("s1")).toMatchObject({
      status: "FAILED",
      error: "WINDOW_CLOSED",
      messageId: null,
      claimedAt: null,
    });
    await sut.execute("s1", AT, NOW);
    expect(send).toHaveBeenCalledTimes(1);
  });

  it("fails with the general code on an unexpected error, whose message is never kept or logged", async () => {
    add();
    send.mockRejectedValue(new TypeError("Bom dia! could not be parsed"));
    await sut.execute("s1", AT, NOW);
    expect(scheduled.read("s1")).toMatchObject({
      status: "FAILED",
      error: "SCHEDULED_MESSAGE_SEND_FAILED",
    });
    expect(JSON.stringify(logger.error.mock.calls)).not.toContain("Bom dia");
    expect(logger.error).toHaveBeenCalledWith(
      expect.objectContaining({ error: "TypeError" }),
      expect.any(String),
    );
  });

  it("cancels it when its chat was deleted", async () => {
    add({ chatId: chatIdOf("bia@lid") });
    conversations.addChat({
      deviceId: "device-9",
      jid: "bia@lid",
      deletedAt: AT,
    });
    await sut.execute("s1", AT, NOW);
    expect(send).not.toHaveBeenCalled();
    expect(scheduled.read("s1")).toMatchObject({
      status: "CANCELED",
      error: null,
    });
  });

  it("cancels it when the chat is deleted while it is sent", async () => {
    add();
    send.mockRejectedValue(
      new NotFoundError("gone", undefined, ErrorCodes.CHAT_NOT_FOUND),
    );
    await sut.execute("s1", AT, NOW);
    expect(scheduled.read("s1")).toMatchObject({ status: "CANCELED" });
  });

  it("logs the outcome without the text", async () => {
    add();
    await sut.execute("s1", AT, NOW);
    expect(logger.info).toHaveBeenCalledWith(
      { accountId: "account-1", scheduledMessageId: "s1", outcome: "SENT" },
      expect.any(String),
    );
  });
});
