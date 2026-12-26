import { AesGcmContentCipher } from "@core/provider/cipher/aes-gcm-content-cipher";
import { noTestDatabase } from "@test/database";
import { mockJobQueue, mockLoggerProvider } from "@test/mocks";
import { prisma } from "./prisma/prisma-client";
import { EventInbox } from "./event-inbox";

describe.skipIf(noTestDatabase)("durable event intake", () => {
  let accountId: string;
  const jobs = mockJobQueue();
  const open = () =>
    new EventInbox(
      new AesGcmContentCipher(Buffer.alloc(32, 7).toString("base64")),
      jobs,
      mockLoggerProvider(),
    );
  const row = () =>
    prisma.event_inbox.findFirstOrThrow({ where: { account_id: accountId } });
  const due = () =>
    prisma.event_inbox.updateMany({
      where: { account_id: accountId },
      data: { due_at: new Date(0) },
    });
  beforeEach(async () => {
    accountId = (await prisma.account.create({ data: { name: "intake" } })).id;
  });
  afterEach(() => prisma.account.delete({ where: { id: accountId } }));
  it("recovers a missed wake, deduplicates and seals the body until application", async () => {
    const event = {
      source: "email" as const,
      accountId,
      targetId: "receiver",
      kind: "receipt",
      payload: { text: "sensitive", at: new Date() },
    };
    jobs.enqueue.mockRejectedValueOnce(new Error("offline"));
    await Promise.all([open().schedule(event), open().schedule(event)]);
    const { id, body } = await row();
    expect(body).not.toContain("sensitive");
    expect(
      await prisma.event_inbox.count({ where: { account_id: accountId } }),
    ).toBe(1);
    await due();
    await open().sweep();
    expect(jobs.enqueue).toHaveBeenCalledWith(
      "event-inbox",
      { id },
      expect.anything(),
    );
    const apply = vi.fn(async () => true);
    await Promise.all([open().process(id, apply), open().process(id, apply)]);
    expect(apply).toHaveBeenCalledExactlyOnceWith(event);
    expect(await row()).toMatchObject({
      state: "applied",
      body: null,
      attempts: 2,
    });
  });
  it.each([true, false])(
    "never grants attempt four after a crash (%s) or exhaustion",
    async (crash) => {
      await open().schedule({
        source: "instagram",
        accountId,
        targetId: "page",
        kind: "reaction",
        payload: {},
      });
      const { id } = await row();
      const apply = vi.fn(async () => false);
      await due();
      await open().process(id, apply);
      if (crash)
        await prisma.event_inbox.update({
          where: { id },
          data: { attempts: 3, state: "leased" },
        });
      await due();
      await open().process(id, apply);
      await due();
      await open().process(id, apply);
      expect(await row()).toMatchObject({
        state: crash ? "unknown" : "exhausted",
        attempts: 3,
        body: null,
      });
      expect(apply).toHaveBeenCalledTimes(crash ? 1 : 2);
    },
  );
  it("replays a sealed receipt, rejecting changed or ambiguous submissions", async () => {
    const run = vi.fn(async () => ({ dealId: "unique" }));
    const submit = (value = 1) =>
      open().once(accountId, "pipeline", "key", { value }, run);
    await submit();
    expect(await submit()).toEqual({ dealId: "unique" });
    await expect(submit(2)).rejects.toThrow("reserved");
    await expect(
      open().once(accountId, "pipeline", "partial", {}, async () => {
        throw new Error("partial");
      }),
    ).rejects.toThrow("partial");
    await expect(
      open().once(accountId, "pipeline", "partial", {}, run),
    ).rejects.toThrow("reserved");
    expect(run).toHaveBeenCalledTimes(1);
  });
});
