import { FakeScheduledMessageQueue } from "@modules/conversations/test/fake-scheduled-message-queue";
import { InMemoryScheduledMessagesRepository } from "@modules/conversations/test/in-memory-scheduled-messages.repository";
import { UpdateScheduledMessageUseCase } from "./update-scheduled-message.use-case";

const NOW = new Date("2026-12-08T12:00:00.000Z");
const SOON = new Date("2026-12-08T12:03:00.000Z");
const IN_AN_HOUR = new Date("2026-12-08T13:00:00.000Z");
const TOMORROW = new Date("2026-12-09T13:00:00.000Z");
const who = (id: string, accountId = "account-1") => ({
  accountId,
  id,
  language: "pt-BR",
});

describe("UpdateScheduledMessageUseCase", () => {
  let scheduled: InMemoryScheduledMessagesRepository;
  let queue: FakeScheduledMessageQueue;
  let sut: UpdateScheduledMessageUseCase;

  beforeEach(() => {
    scheduled = new InMemoryScheduledMessagesRepository();
    queue = new FakeScheduledMessageQueue();
    sut = new UpdateScheduledMessageUseCase(scheduled, queue);
  });

  it("moves one that waits to a new time and asks for the job of that time", async () => {
    const { id } = scheduled.add({ scheduledAt: IN_AN_HOUR });
    const dto = await sut.execute(who(id), { scheduledAt: TOMORROW }, NOW);
    expect(dto).toMatchObject({
      status: "SCHEDULED",
      scheduledAt: TOMORROW.toISOString(),
      body: "Bom dia!",
    });
    expect(queue.asked).toEqual([{ id, scheduledAt: TOMORROW }]);
  });

  it("changes only the text, even minutes before its time", async () => {
    const { id } = scheduled.add({ scheduledAt: SOON });
    const dto = await sut.execute(who(id), { body: "Boa tarde!" }, NOW);
    expect(dto).toMatchObject({
      body: "Boa tarde!",
      scheduledAt: SOON.toISOString(),
    });
    expect(queue.asked).toEqual([{ id, scheduledAt: SOON }]);
  });

  it("takes the same time again without checking the window", async () => {
    const { id } = scheduled.add({ scheduledAt: SOON });
    await expect(
      sut.execute(who(id), { body: "oi", scheduledAt: SOON }, NOW),
    ).resolves.toMatchObject({ body: "oi" });
  });

  it.each([
    ["too_soon", SOON],
    ["too_far", new Date("2027-03-09T12:00:01.000Z")],
  ])("refuses a new time %s (422)", async (reason, scheduledAt) => {
    const { id } = scheduled.add({ scheduledAt: IN_AN_HOUR });
    await expect(
      sut.execute(who(id), { scheduledAt }, NOW),
    ).rejects.toMatchObject({
      statusCode: 422,
      code: "SCHEDULED_MESSAGE_TIME_INVALID",
      details: { reason },
    });
    expect(scheduled.read(id)?.scheduledAt).toEqual(IN_AN_HOUR);
    expect(queue.asked).toEqual([]);
  });

  it("puts a failed one back to waiting, with a new time and no error", async () => {
    const { id } = scheduled.add({
      scheduledAt: new Date("2026-12-08T09:00:00.000Z"),
      status: "FAILED",
      error: "WINDOW_CLOSED",
    });
    const dto = await sut.execute(who(id), { scheduledAt: TOMORROW }, NOW);
    expect(dto).toMatchObject({ status: "SCHEDULED", error: null });
    expect(queue.asked).toEqual([{ id, scheduledAt: TOMORROW }]);
  });

  it("asks a failed one for a new time: its own is past (422)", async () => {
    const { id } = scheduled.add({
      scheduledAt: new Date("2026-12-08T09:00:00.000Z"),
      status: "FAILED",
      error: "WINDOW_CLOSED",
    });
    await expect(
      sut.execute(who(id), { body: "de novo" }, NOW),
    ).rejects.toMatchObject({
      code: "SCHEDULED_MESSAGE_TIME_INVALID",
      details: { reason: "too_soon" },
    });
    expect(scheduled.read(id)).toMatchObject({ status: "FAILED" });
  });

  it("does not put a failed one back when the chat already has 20 waiting (409)", async () => {
    for (let index = 0; index < 20; index++) scheduled.add();
    const { id } = scheduled.add({ status: "FAILED", error: "WINDOW_CLOSED" });
    await expect(
      sut.execute(who(id), { scheduledAt: TOMORROW }, NOW),
    ).rejects.toMatchObject({
      statusCode: 409,
      code: "SCHEDULED_MESSAGE_LIMIT_REACHED",
    });
    expect(scheduled.read(id)).toMatchObject({ status: "FAILED" });
  });

  it.each([
    ["SENT", { status: "SENT", messageId: "m1" }],
    ["CANCELED", { status: "CANCELED" }],
  ] as const)("does not change one that is %s (409)", async (_, state) => {
    const { id } = scheduled.add(state);
    await expect(
      sut.execute(who(id), { body: "oi" }, NOW),
    ).rejects.toMatchObject({
      statusCode: 409,
      code: "SCHEDULED_MESSAGE_NOT_EDITABLE",
    });
  });

  it("does not change one that is being sent right now (409)", async () => {
    const { id } = scheduled.add({
      scheduledAt: NOW,
      claimedAt: new Date(NOW.getTime() - 1000),
    });
    await expect(
      sut.execute(who(id), { body: "tarde demais" }, NOW),
    ).rejects.toMatchObject({ code: "SCHEDULED_MESSAGE_NOT_EDITABLE" });
    expect(scheduled.read(id)?.body).toBe("Bom dia!");
    expect(queue.asked).toEqual([]);
  });

  it("does not find one of another account, nor one that does not exist (404)", async () => {
    const { id } = scheduled.add();
    for (const input of [who(id, "account-2"), who("missing")]) {
      await expect(
        sut.execute(input, { body: "oi" }, NOW),
      ).rejects.toMatchObject({
        statusCode: 404,
        code: "SCHEDULED_MESSAGE_NOT_FOUND",
      });
    }
    expect(scheduled.read(id)?.body).toBe("Bom dia!");
  });

  describe("whose it is", () => {
    const author = {
      type: "agent",
      id: "agent-1",
      name: "SDR",
      color: 0,
    } as const;

    it("an agent changes its own, the cancel on a reply too", async () => {
      const { id } = scheduled.add({ scheduledAt: IN_AN_HOUR, author });
      await expect(
        sut.execute(
          { ...who(id), agentId: "agent-1" },
          { cancelOnReply: true },
          NOW,
        ),
      ).resolves.toMatchObject({ cancelOnReply: true, body: "Bom dia!" });
    });

    it("an agent does not find what somebody else scheduled (404)", async () => {
      const ofMember = scheduled.add({ scheduledAt: IN_AN_HOUR });
      const ofOther = scheduled.add({
        scheduledAt: IN_AN_HOUR,
        author: { ...author, id: "agent-2" },
      });
      for (const { id } of [ofMember, ofOther]) {
        await expect(
          sut.execute({ ...who(id), agentId: "agent-1" }, { body: "x" }, NOW),
        ).rejects.toMatchObject({ code: "SCHEDULED_MESSAGE_NOT_FOUND" });
      }
    });

    it("a person does not write in an agent's name (409)", async () => {
      const { id } = scheduled.add({ scheduledAt: IN_AN_HOUR, author });
      await expect(
        sut.execute(who(id), { body: "x" }, NOW),
      ).rejects.toMatchObject({ code: "SCHEDULED_MESSAGE_NOT_EDITABLE" });
      expect(scheduled.read(id)).toMatchObject({ body: "Bom dia!" });
    });
  });
});
