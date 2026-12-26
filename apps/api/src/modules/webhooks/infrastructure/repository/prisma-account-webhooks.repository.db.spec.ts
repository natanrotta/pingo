import { randomUUID } from "node:crypto";
import { prisma } from "@core/database/prisma/prisma-client";
import { noTestDatabase } from "@test/database";
import { PrismaAccountWebhooksRepository } from "./prisma-account-webhooks.repository";

describe.skipIf(noTestDatabase)("account webhooks (Postgres)", () => {
  const sut = new PrismaAccountWebhooksRepository();
  let accountId: string;
  let otherAccountId: string;

  const add = (account = accountId, max = 5) =>
    sut.create(
      {
        id: randomUUID(),
        accountId: account,
        url: "https://e.com/hook",
        sealedSecret: "sealed",
        eventTypes: ["deal.won"],
        pipelineIds: [],
      },
      max,
    );
  const work = (webhookId: string, account = accountId) => ({
    accountId: account,
    webhookId,
  });
  const reserve = async (id: string) => {
    const row = await prisma.webhook_delivery.create({
      data: {
        account_webhook_id: id,
        event_id: randomUUID(),
        event_seq: 1,
        event_type: "deal.won",
        payload: "{}",
      },
    });
    const claim = await prisma.webhook_delivery.update({
      where: { id: row.id },
      data: { attempts: 1, next_attempt_at: new Date(Date.now() + 30000) },
    });
    return {
      id: claim.id,
      claimId: claim.claim_id,
      cycle: claim.cycle,
      attempts: claim.attempts,
      nextAttemptAt: claim.next_attempt_at,
    };
  };
  const recordDead = async (
    target: ReturnType<typeof work>,
    options: { gone: boolean; max: number },
  ) =>
    sut.recordDead(target, options, await reserve(target.webhookId), {
      error: "http_error",
      statusCode: options.gone ? 410 : 500,
    });
  const newAccount = async () =>
    (await prisma.account.create({ data: { name: "db spec" } })).id;

  beforeEach(async () => {
    accountId = await newAccount();
    otherAccountId = await newAccount();
  });
  afterEach(() =>
    prisma.account.deleteMany({
      where: { id: { in: [accountId, otherAccountId] } },
    }),
  );

  it("never has more than the maximum, even with two at once", async () => {
    await add(accountId, 2);
    const made = await Promise.all([add(accountId, 2), add(accountId, 2)]);
    expect(made.filter(Boolean)).toHaveLength(1);
    expect(await sut.list(accountId)).toHaveLength(2);
    expect(await add(otherAccountId, 2)).not.toBeNull();
  });

  it("belongs to its account", async () => {
    const { id } = (await add())!;
    expect(await sut.findById(otherAccountId, id)).toBeNull();
    expect(await sut.update(otherAccountId, id, { paused: true })).toBeNull();
    expect(await sut.delete(otherAccountId, id)).toBe(false);
    await recordDead(work(id, otherAccountId), { gone: true, max: 1 });
    expect((await sut.findById(accountId, id))?.paused).toBeNull();
    expect(await sut.delete(accountId, id)).toBe(true);
    expect(await sut.findById(accountId, id)).toBeNull();
  });

  it("listens unless paused, and only with the module", async () => {
    const { id } = (await add())!;
    expect(await sut.listListening(accountId)).toHaveLength(1);
    await sut.update(accountId, id, { paused: true });
    expect(await sut.listListening(accountId)).toEqual([]);
    await sut.update(accountId, id, { paused: false });
    await prisma.account_feature.deleteMany({
      where: { account_id: accountId },
    });
    expect(await sut.listListening(accountId)).toEqual([]);
  });

  it("started again, listens from then on, with no failure counted", async () => {
    const { id } = (await add())!;
    await recordDead(work(id), { gone: false, max: 2 });
    expect(await recordDead(work(id), { gone: false, max: 2 })).toBe(
      "failures",
    );
    const paused = await sut.findById(accountId, id);
    expect(paused?.paused?.reason).toBe("failures");

    // Pausing what is paused changes nothing of why.
    await sut.update(accountId, id, { paused: true });
    expect((await sut.findById(accountId, id))?.paused).toEqual(paused?.paused);

    const before = new Date();
    const again = await sut.update(accountId, id, { paused: false });
    expect(again?.paused).toBeNull();
    expect(again?.listenedAt(new Date(before.getTime() - 1))).toBe(false);
    expect(await recordDead(work(id), { gone: false, max: 2 })).toBeNull();
  });

  it("is paused by the failures in a row, once", async () => {
    const { id } = (await add())!;
    const dead = () => recordDead(work(id), { gone: false, max: 3 });
    expect([await dead(), await dead()]).toEqual([null, null]);
    await sut.recordDelivered(work(id), await reserve(id), 200);
    expect([await dead(), await dead()]).toEqual([null, null]);
    const results = await Promise.all([dead(), dead()]);
    expect(results.filter(Boolean)).toEqual(["failures"]);
  });

  it("is paused at once by an address that is gone", async () => {
    const { id } = (await add())!;
    const gone = () => recordDead(work(id), { gone: true, max: 20 });
    expect(await gone()).toBe("gone");
    expect(await gone()).toBeNull();
  });

  it("changes only what it is told to", async () => {
    const { id } = (await add())!;
    await sut.update(accountId, id, { pipelineIds: ["p1"] });
    const changed = await sut.update(accountId, id, {
      eventTypes: ["deal.lost"],
    });
    expect(changed?.toJSON()).toMatchObject({
      url: "https://e.com/hook",
      eventTypes: ["deal.lost"],
      pipelineIds: ["p1"],
      failed: 0,
    });
    expect(changed?.sealedSecret).toBe("sealed");
    const moved = await sut.update(accountId, id, {
      url: "https://e.com/new",
      sealedSecret: "another",
    });
    expect(moved).toMatchObject({
      url: "https://e.com/new",
      sealedSecret: "another",
    });
  });

  it("warns the ADMINs who can enter the account", async () => {
    const member = (
      role: "ADMIN" | "USER",
      email: string,
      user: { status?: "PENDING"; deleted_at?: Date } = {},
      deleted_at: Date | null = null,
    ) =>
      prisma.user.create({
        data: {
          account_id: accountId,
          name: email,
          email: `${randomUUID()}-${email}`,
          ...user,
          memberships: { create: { account_id: accountId, role, deleted_at } },
        },
      });
    const gone = new Date();
    await member("ADMIN", "admin");
    await member("USER", "user");
    await member("ADMIN", "pending", { status: "PENDING" });
    await member("ADMIN", "removed", {}, gone);
    expect((await sut.listAdmins(accountId)).map(({ name }) => name)).toEqual([
      "admin",
    ]);
  });
});
