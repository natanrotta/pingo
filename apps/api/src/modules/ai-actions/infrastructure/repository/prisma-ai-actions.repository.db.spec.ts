import { randomUUID } from "node:crypto";
import { prisma } from "@core/database/prisma/prisma-client";
import type { ai_action_status } from "@generated/prisma/client";
import { DecideAiActionUseCase } from "@modules/ai-actions/application/use-case/actions";
import { setupActions } from "@modules/ai-actions/test/actions-harness";
import { FakeAgentWorkGateway } from "@modules/ai-actions/test/fake-agent-work.gateway";
import { ErrorCodes } from "@shared/error/error-codes";
import { noTestDatabase } from "@test/database";
import { mockLoggerProvider } from "@test/mocks";
import { PrismaAiActionsRepository } from "./prisma-ai-actions.repository";

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const ASK = { askAgainMs: MINUTE, interruptedMs: 10 * MINUTE };

describe.skipIf(noTestDatabase)("PrismaAiActionsRepository", () => {
  const repo = new PrismaAiActionsRepository();
  const accountId = randomUUID();
  const admins = [randomUUID(), randomUUID()];
  let agentId = "";

  beforeAll(async () => {
    await prisma.account.create({
      data: { id: accountId, name: "actions" },
    });
    for (const id of admins) {
      await prisma.user.create({
        data: {
          id,
          account_id: accountId,
          name: `Admin ${id.slice(0, 4)}`,
          email: `${id}@example.org`,
          memberships: { create: { account_id: accountId, role: "ADMIN" } },
        },
      });
    }
    ({ id: agentId } = await prisma.agent.create({
      data: {
        account_id: accountId,
        key: randomUUID(),
        name: "SDR",
        source: "MCP",
      },
    }));
  });
  afterEach(async () => {
    await prisma.account_event.deleteMany({ where: { account_id: accountId } });
    await prisma.ai_action.deleteMany({ where: { account_id: accountId } });
  });
  afterAll(async () => {
    await prisma.agent.deleteMany({ where: { account_id: accountId } });
    await prisma.user.deleteMany({ where: { id: { in: admins } } });
    await prisma.account.delete({ where: { id: accountId } });
  });

  const request = async (): Promise<string> => {
    const created = await repo.create({
      accountId,
      agentId,
      tokenId: null,
      kind: "create_contact",
      mode: "approval",
      status: "pending",
      title: "Criar contato",
      args: { name: "Ana" },
      code: "AB23",
    });
    return created!.id;
  };
  const old = async (
    status: ai_action_status,
    data: { run_at?: Date; expires_at?: Date; at?: Date } = {},
  ): Promise<string> => {
    const { at = new Date(), ...rest } = data;
    const { id } = await prisma.ai_action.create({
      data: {
        account_id: accountId,
        agent_id: agentId,
        kind: "create_contact",
        mode: "APPROVAL",
        status,
        title: "Criar contato",
        code: "AB23",
        created_at: at,
        updated_at: at,
        ...rest,
      },
    });
    return id;
  };
  const approve = (id: string, userId = admins[0]!) =>
    repo.transition(accountId, id, ["pending"], {
      status: "approved",
      asAdmin: userId,
      decidedByUserId: userId,
      decidedVia: "dashboard",
      runAt: new Date(),
      event: { type: "decided", detail: { decision: "approved", userId } },
    });

  describe("a call of a work", () => {
    const newWork = async (): Promise<string> => {
      const { id } = await prisma.agent_work.create({
        data: {
          account_id: accountId,
          agent_id: agentId,
          subject_type: "contact",
          subject_id: randomUUID(),
          status: "queued",
          event_count: 1,
          due_at: new Date(),
        },
      });
      return id;
    };
    const call = (workId: string, workCall: string | null = "call") =>
      repo.create({
        accountId,
        agentId,
        tokenId: null,
        kind: "create_contact",
        mode: "direct",
        status: "executing",
        title: "Criar contato",
        args: {},
        code: "AB23",
        workId,
        workCall,
        runAt: new Date(),
      });

    it("is one row, at the same time too, until it fails", async () => {
      const workId = await newWork();
      const both = await Promise.all([call(workId), call(workId)]);
      const [first] = both.filter((row) => row !== null);
      expect(both.filter((row) => row === null)).toHaveLength(1);
      expect(
        (await repo.findByWorkCall(accountId, { workId, call: "call" }))?.id,
      ).toBe(first!.id);
      expect(
        await repo.findByWorkCall(randomUUID(), { workId, call: "call" }),
      ).toBeNull();

      // Other data, another work, or no call to tell apart: another row.
      expect(await call(workId, "other")).not.toBeNull();
      expect(await call(await newWork())).not.toBeNull();
      expect(await call(workId, null)).not.toBeNull();
      expect(await call(workId, null)).not.toBeNull();

      await repo.transition(accountId, first!.id, ["executing"], {
        status: "failed",
        error: "Channel is off",
        event: { type: "failed" },
      });
      expect(
        await repo.findByWorkCall(accountId, { workId, call: "call" }),
      ).toBeNull();
      expect(await call(workId)).not.toBeNull();
    });

    it("a handoff that was given back still holds its call", async () => {
      const workId = await newWork();
      const row = await call(workId);
      await prisma.ai_action.update({
        where: { id: row!.id },
        data: { status: "HANDOFF_CLOSED" },
      });
      expect(await call(workId)).toBeNull();
      expect(
        (await repo.findByWorkCall(accountId, { workId, call: "call" }))?.id,
      ).toBe(row!.id);
    });

    it("stays in the history when its work is gone", async () => {
      const workId = await newWork();
      const row = await call(workId);
      await prisma.agent_work.delete({ where: { id: workId } });
      expect(
        (await repo.findById(accountId, row!.id))?.toJSON().workId,
      ).toBeNull();
    });
  });

  it("two people who answer at once: one yes, one line and one event", async () => {
    const id = await request();
    const { runs, notifier } = setupActions();
    const decide = new DecideAiActionUseCase(
      repo,
      new FakeAgentWorkGateway(),
      runs,
      notifier,
      mockLoggerProvider(),
    );
    const answers = await Promise.allSettled(
      admins.map((userId) =>
        decide.execute({
          accountId,
          userId,
          actionId: id,
          decision: "approved",
        }),
      ),
    );

    const lost = answers.filter((answer) => answer.status === "rejected");
    expect(lost).toHaveLength(1);
    expect(lost[0]?.reason).toMatchObject({
      code: ErrorCodes.AI_ACTION_NOT_PENDING,
    });
    const events = await repo.findEvents(accountId, id);
    expect(events.map(({ type }) => type)).toEqual(["requested", "decided"]);
    const { decidedBy } = (await repo.findById(accountId, id))!.toJSON();
    expect(events.at(-1)?.by).toEqual(decidedBy);
    expect(
      await prisma.account_event.count({
        where: { account_id: accountId, type: "action.decided" },
      }),
    ).toBe(1);
  });

  it("a request has 72 hours, and a run is claimed and settled once", async () => {
    const id = await request();
    const pending = (await repo.findById(accountId, id))!;
    expect(
      Math.abs(pending.expiresAt.getTime() - Date.now() - 72 * HOUR),
    ).toBeLessThan(MINUTE);
    await approve(id);

    const runAt = new Date();
    const claim = () =>
      repo.transition(accountId, id, ["approved"], {
        status: "executing",
        runAt,
      });
    const claims = await Promise.all([claim(), claim(), claim()]);
    expect(claims.filter((claimed) => claimed !== null)).toHaveLength(1);

    const settle = (ofRun: Date) =>
      repo.transition(accountId, id, ["executing", "unconfirmed"], {
        status: "executed",
        result: { id: "c1" },
        ofRun,
        event: { type: "executed" },
      });
    expect(await settle(new Date(runAt.getTime() - 1))).toBeNull();
    expect((await settle(runAt))?.status).toBe("executed");
    expect(await settle(runAt)).toBeNull();
  });

  it("never claims what the version before the queue approved", async () => {
    const id = await old("APPROVED");
    expect(
      await repo.transition(accountId, id, ["approved"], {
        status: "executing",
        runAt: new Date(),
      }),
    ).toBeNull();
  });

  it("a yes needs who gives it, and a reason and an end are kept", async () => {
    const id = await request();
    const event = { type: "decided" as const };
    expect(
      await repo.transition(accountId, id, ["pending"], {
        status: "approved",
        event,
      }),
    ).toBeNull();
    const refused = await repo.transition(accountId, id, ["pending"], {
      status: "refused",
      decidedVia: "dashboard",
      decidedByUserId: admins[0]!,
      decisionReason: "Menos desconto",
      event,
    });
    expect(refused?.toJSON()).toMatchObject({
      status: "refused",
      decisionReason: "Menos desconto",
      expiresAt: null,
    });
  });

  it("lists what time changed, of each kind, and nothing before its time", async () => {
    const now = new Date();
    const ago = (ms: number) => new Date(now.getTime() - ms);
    const expired = [
      await old("PENDING", { expires_at: now }),
      // Of the version before this one, which writes no deadline.
      await old("PENDING", { at: ago(72 * HOUR) }),
    ];
    const notRun = await old("APPROVED", { run_at: ago(MINUTE) });
    const interrupted = [
      await old("EXECUTING", { run_at: ago(10 * MINUTE) }),
      await old("APPROVED", { at: ago(10 * MINUTE) }),
    ];
    const ran = await old("APPROVED", { at: ago(10 * MINUTE) });
    await repo.addEvent(accountId, ran, "executed");
    // None of these is late.
    await old("PENDING", { expires_at: new Date(now.getTime() + 1000) });
    await old("PENDING", { at: ago(71 * HOUR) });
    await old("APPROVED", { run_at: ago(MINUTE - 1000) });
    await old("APPROVED", { at: ago(9 * MINUTE) });
    await old("EXECUTING", { run_at: ago(9 * MINUTE) });
    await old("UNCONFIRMED", { run_at: ago(HOUR) });
    await old("HANDOFF_OPEN", { at: ago(100 * HOUR) });

    const stalled = await repo.listStalledInternal(now, ASK, 500);
    const mine = (key: keyof typeof stalled) =>
      stalled[key]
        .filter((ref) => ref.accountId === accountId)
        .map(({ id }) => id)
        .sort();
    expect(mine("expired")).toEqual([...expired].sort());
    expect(mine("notRun")).toEqual([notRun]);
    expect(mine("interrupted")).toEqual([...interrupted].sort());
    expect(mine("ran")).toEqual([ran]);
  });

  it("commits exactly one answer with a decision, without notification or a time window", async () => {
    const at = new Date(Date.now() - 3 * HOUR);
    await prisma.agent.update({
      where: { id: agentId },
      data: { hears_since: at },
    });
    const id = await request();
    const where = { agent_id: agentId, subject_type: "action", subject_id: id };
    await expect(
      prisma.$transaction(async (tx) => {
        await tx.ai_action.update({
          where: { id },
          data: { status: "REFUSED", decided_at: at, decided_via: "DASHBOARD" },
        });
        expect(await tx.agent_work.count({ where })).toBe(1);
        throw new Error("rollback");
      }),
    ).rejects.toThrow("rollback");
    expect(await prisma.agent_work.count({ where })).toBe(0);
    await repo.transition(accountId, id, ["pending"], {
      status: "refused",
      decidedVia: "dashboard",
      decidedAt: at,
      decidedByUserId: admins[0]!,
      event: { type: "decided" },
    });
    await prisma.ai_action.update({
      where: { id },
      data: { status: "REFUSED", updated_at: at },
    });
    const rows = await prisma.agent_work.findMany({ where });
    expect(rows).toMatchObject([
      { status: "queued", event_types: ["action.decided"] },
    ]);
    const missed = await old("EXPIRED", {
      at,
      expires_at: new Date(at.getTime() - 1),
    });
    await prisma.agent.update({
      where: { id: agentId },
      data: { hears: { "action.decided": false } },
    });
    const ignored = await old("EXPIRED", { at, expires_at: at });
    expect(
      await prisma.agent_work.count({
        where: { ...where, subject_id: { in: [missed, ignored] } },
      }),
    ).toBe(0);
    await prisma.agent.update({
      where: { id: agentId },
      data: { hears: {}, hears_since: new Date() },
    });
  });

  it("the badge counts who waits for a person, and Pendentes also lists what runs", async () => {
    for (const status of [
      "PENDING",
      "HANDOFF_OPEN",
      "UNCONFIRMED",
      "APPROVED",
      "EXECUTING",
      "EXPIRED",
      "CANCELLED",
      "HANDOFF_CLOSED",
      "EXECUTED",
    ] as const) {
      await old(status);
    }
    expect(await repo.countPending(accountId)).toBe(3);
    expect((await repo.statsByAgent(accountId)).get(agentId)?.pending).toBe(3);
    const statusesOf = async (open: boolean) =>
      (await repo.list(accountId, { open, limit: 50 })).items
        .map(({ status }) => status)
        .sort();
    expect(await statusesOf(true)).toEqual([
      "approved",
      "executing",
      "handoff_open",
      "pending",
      "unconfirmed",
    ]);
    expect(await statusesOf(false)).toEqual([
      "cancelled",
      "executed",
      "expired",
      "handoff_closed",
    ]);
  });
});
