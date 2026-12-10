import { chatIdOf } from "@modules/conversations/test/chat.factory";
import { FakeScheduledMessageQueue } from "@modules/conversations/test/fake-scheduled-message-queue";
import { InMemoryConversationsRepository } from "@modules/conversations/test/in-memory-conversations.repository";
import { InMemoryScheduledMessagesRepository } from "@modules/conversations/test/in-memory-scheduled-messages.repository";
import { CreateScheduledMessageUseCase } from "./create-scheduled-message.use-case";

const NOW = new Date("2026-12-08T12:00:00.000Z");
const IN_AN_HOUR = new Date("2026-12-08T13:00:00.000Z");
const CHAT = chatIdOf("ana@lid");
const WHO = {
  accountId: "account-1",
  userId: "user-1",
  chatId: CHAT,
  language: "pt-BR",
};

describe("CreateScheduledMessageUseCase", () => {
  let scheduled: InMemoryScheduledMessagesRepository;
  let conversations: InMemoryConversationsRepository;
  let queue: FakeScheduledMessageQueue;
  let sut: CreateScheduledMessageUseCase;

  beforeEach(() => {
    scheduled = new InMemoryScheduledMessagesRepository();
    conversations = new InMemoryConversationsRepository();
    conversations.addChat({ deviceId: "device-9", jid: "ana@lid" });
    queue = new FakeScheduledMessageQueue();
    sut = new CreateScheduledMessageUseCase(scheduled, conversations, queue);
  });

  it("saves the text for the chat's device, as the person who asks, and asks for its job", async () => {
    const dto = await sut.execute(
      WHO,
      { body: "Bom dia!", scheduledAt: IN_AN_HOUR },
      NOW,
    );
    expect(dto).toMatchObject({
      chatId: CHAT,
      deviceId: "device-9",
      body: "Bom dia!",
      scheduledAt: IN_AN_HOUR.toISOString(),
      status: "SCHEDULED",
      messageId: null,
      error: null,
    });
    expect(scheduled.read(dto.id)).toMatchObject({
      accountId: "account-1",
      createdByUserId: "user-1",
    });
    expect(queue.asked).toEqual([{ id: dto.id, scheduledAt: IN_AN_HOUR }]);
  });

  it("does not find a chat of another account (404)", async () => {
    await expect(
      sut.execute(
        { ...WHO, accountId: "account-2" },
        { body: "oi", scheduledAt: IN_AN_HOUR },
        NOW,
      ),
    ).rejects.toMatchObject({ statusCode: 404, code: "CHAT_NOT_FOUND" });
    expect(queue.asked).toEqual([]);
  });

  it("does not find a deleted chat (404)", async () => {
    conversations.addChat({
      deviceId: "device-9",
      jid: "bia@lid",
      deletedAt: NOW,
    });
    await expect(
      sut.execute(
        { ...WHO, chatId: chatIdOf("bia@lid") },
        { body: "oi", scheduledAt: IN_AN_HOUR },
        NOW,
      ),
    ).rejects.toMatchObject({ code: "CHAT_NOT_FOUND" });
  });

  it.each([
    ["too_soon", new Date("2026-12-08T12:04:59.000Z")],
    ["too_far", new Date("2027-03-09T12:00:01.000Z")],
  ])("refuses a time %s (422)", async (reason, scheduledAt) => {
    await expect(
      sut.execute(WHO, { body: "oi", scheduledAt }, NOW),
    ).rejects.toMatchObject({
      statusCode: 422,
      code: "SCHEDULED_MESSAGE_TIME_INVALID",
      details: { reason },
    });
    expect(queue.asked).toEqual([]);
  });

  it("stops at 20 waiting in one chat (409); failed and sent ones do not count", async () => {
    for (let index = 0; index < 19; index++) scheduled.add({ chatId: CHAT });
    scheduled.add({ chatId: CHAT, status: "FAILED", error: "WINDOW_CLOSED" });
    scheduled.add({ chatId: CHAT, status: "SENT", messageId: "m1" });
    scheduled.add({ chatId: "another-chat" });
    const dto = { body: "oi", scheduledAt: IN_AN_HOUR };

    await expect(sut.execute(WHO, dto, NOW)).resolves.toMatchObject({
      status: "SCHEDULED",
    });
    await expect(sut.execute(WHO, dto, NOW)).rejects.toMatchObject({
      statusCode: 409,
      code: "SCHEDULED_MESSAGE_LIMIT_REACHED",
      details: { max: 20 },
    });
    expect(queue.asked).toHaveLength(1);
  });

  it("takes the message back when its job cannot be queued", async () => {
    queue.sendAt.mockRejectedValueOnce(new Error("queue down"));

    await expect(
      sut.execute(WHO, { body: "Oi", scheduledAt: IN_AN_HOUR }, NOW),
    ).rejects.toThrow("queue down");

    expect(await scheduled.listOpenByChat(WHO.accountId, CHAT)).toEqual([]);
  });
});
