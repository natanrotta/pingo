import { InMemoryScheduledMessagesRepository } from "@modules/conversations/test/in-memory-scheduled-messages.repository";
import { CancelScheduledMessageUseCase } from "./cancel-scheduled-message.use-case";

const NOW = new Date("2026-12-08T12:00:00.000Z");

describe("CancelScheduledMessageUseCase", () => {
  let scheduled: InMemoryScheduledMessagesRepository;
  let sut: CancelScheduledMessageUseCase;

  beforeEach(() => {
    scheduled = new InMemoryScheduledMessagesRepository();
    sut = new CancelScheduledMessageUseCase(scheduled);
  });

  it("cancels one that waits", async () => {
    const { id } = scheduled.add();
    await sut.execute("account-1", id, NOW);
    expect(scheduled.read(id)).toMatchObject({ status: "CANCELED" });
  });

  it("cancels one that failed, and drops its error", async () => {
    const { id } = scheduled.add({ status: "FAILED", error: "WINDOW_CLOSED" });
    await sut.execute("account-1", id, NOW);
    expect(scheduled.read(id)).toMatchObject({
      status: "CANCELED",
      error: null,
    });
  });

  it("changes nothing when it is already canceled", async () => {
    const { id } = scheduled.add({ status: "CANCELED" });
    await expect(sut.execute("account-1", id, NOW)).resolves.toBeUndefined();
  });

  it("does not cancel one that was sent (409)", async () => {
    const { id } = scheduled.add({ status: "SENT", messageId: "m1" });
    await expect(sut.execute("account-1", id, NOW)).rejects.toMatchObject({
      statusCode: 409,
      code: "SCHEDULED_MESSAGE_NOT_EDITABLE",
    });
    expect(scheduled.read(id)).toMatchObject({ status: "SENT" });
  });

  it("does not cancel one that is being sent right now (409)", async () => {
    const { id } = scheduled.add({ claimedAt: new Date(NOW.getTime() - 1000) });
    await expect(sut.execute("account-1", id, NOW)).rejects.toMatchObject({
      code: "SCHEDULED_MESSAGE_NOT_EDITABLE",
    });
    expect(scheduled.read(id)).toMatchObject({ status: "SCHEDULED" });
  });

  it("does not find one of another account, nor one that does not exist (404)", async () => {
    const { id } = scheduled.add();
    for (const [account, target] of [
      ["account-2", id],
      ["account-1", "missing"],
    ] as const) {
      await expect(sut.execute(account, target, NOW)).rejects.toMatchObject({
        statusCode: 404,
        code: "SCHEDULED_MESSAGE_NOT_FOUND",
      });
    }
    expect(scheduled.read(id)).toMatchObject({ status: "SCHEDULED" });
  });
});
