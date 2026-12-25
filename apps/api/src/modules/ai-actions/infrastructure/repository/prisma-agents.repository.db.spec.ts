import { randomUUID } from "node:crypto";
import { DEFAULT_AGENT_HEARS, type PlatformFeature } from "@pingo/shared-types";
import { prisma } from "@core/database/prisma/prisma-client";
import { noTestDatabase } from "@test/database";
import { PrismaAgentsRepository } from "./prisma-agents.repository";

describe.skipIf(noTestDatabase)(
  "the queue settings of an agent (Postgres)",
  () => {
    const agents = new PrismaAgentsRepository();
    let accountId: string;

    const create = (data: object = {}) =>
      agents.create({
        accountId,
        key: randomUUID(),
        name: "SDR",
        color: 1,
        active: true,
        source: "dashboard",
        policy: {},
        responseWebhookUrl: null,
        ...data,
      });
    const read = async (id: string) => (await agents.findById(accountId, id))!;
    const row = (id: string) =>
      prisma.agent.findUniqueOrThrow({ where: { id } });

    beforeEach(async () => {
      const account = await prisma.account.create({
        data: { name: "db spec" },
      });
      accountId = account.id;
    });
    afterEach(() => prisma.account.delete({ where: { id: accountId } }));

    it("one that is not told what to hear hears the answers to its requests", async () => {
      const { id } = await create();
      expect((await read(id)).toJSON()).toMatchObject({
        hears: DEFAULT_AGENT_HEARS,
        reach: { unassigned: false, pipelineIds: [], deviceIds: [] },
        queuePaused: null,
        confirmsDone: false,
      });
      const reach = { unassigned: true, pipelineIds: ["p"], deviceIds: ["d"] };
      const chosen = await create({
        hears: { "deal.won": true },
        reach,
        confirmsDone: true,
      });
      expect((await read(chosen.id)).toJSON()).toMatchObject({
        hears: { "deal.won": true },
        reach,
        confirmsDone: true,
      });
    });

    it("resumed or turned on, it hears only from then", async () => {
      const { id } = await create();
      const old = new Date("2026-01-01T00:00:00Z");
      for (const [stop, start] of [
        [{ queuePaused: true }, { queuePaused: false }],
        [{ active: false }, { active: true }],
      ]) {
        await prisma.agent.update({
          where: { id },
          data: { hears_since: old },
        });
        await agents.update(accountId, id, stop!);
        expect((await read(id)).takesWork).toBe(false);
        // Said again, it was going already: it misses nothing.
        await agents.update(accountId, id, start!);
        const since = (await row(id)).hears_since;
        expect(since.getTime()).toBeGreaterThan(Date.now() - 60_000);
        await agents.update(accountId, id, start!);
        expect((await row(id)).hears_since).toEqual(since);
      }
    });

    it("takes works while it is on, in an account with the modules", async () => {
      const { id } = await create();
      const taking = async (...modules: PlatformFeature[]) =>
        (await agents.listTakingWorkInternal([accountId], modules)).map(
          (agent) => agent.id,
        );
      await prisma.account_feature.createMany({
        data: [{ account_id: accountId, key: "MCP" }],
        skipDuplicates: true,
      });
      await prisma.account_feature.deleteMany({
        where: { account_id: accountId, key: "AI_ACTIONS" },
      });
      expect(await taking("MCP")).toEqual([id]);
      expect(await taking("MCP", "AI_ACTIONS")).toEqual([]);
      expect(await agents.listTakingWorkInternal([], ["MCP"])).toEqual([]);

      await prisma.agent.update({ where: { id }, data: { active: false } });
      expect(await taking("MCP")).toEqual([]);
    });

    it("only what fails in a row pauses it, once, and a person's pause stays theirs", async () => {
      const { id } = await create();
      const dead = (gone = false) =>
        agents.recordDead(accountId, id, { gone, max: 2 });
      expect(await dead()).toBeNull();
      await agents.recordAccepted(accountId, id);
      expect(await dead()).toBeNull();
      expect(await dead()).toBe("failures");
      expect(await dead(true)).toBeNull();
      expect((await read(id)).toJSON().queuePaused?.reason).toBe("failures");

      // Resumed, the count starts over.
      await agents.update(accountId, id, { queuePaused: false });
      expect(await dead()).toBeNull();
      await agents.update(accountId, id, { queuePaused: true });
      expect(await dead(true)).toBeNull();
      expect((await read(id)).toJSON().queuePaused?.reason).toBe("manual");
    });

    it("only one tells of a loop, and only the ADMINs hear", async () => {
      const { id } = await create();
      const claim = async (before: Date) =>
        (await agents.claimLoopNotices(before))
          .filter((agent) => agent.accountId === accountId)
          .map((agent) => agent.id);
      const before = new Date(Date.now() - 1000);
      expect(await claim(before)).toEqual([]);
      await prisma.agent_work.create({
        data: {
          account_id: accountId,
          agent_id: id,
          subject_type: "deal",
          subject_id: randomUUID(),
          status: "held",
          event_count: 1,
          due_at: new Date(Date.now() - 1000),
        },
      });
      // The brake let go of it: it only waits for the agent.
      expect(await claim(before)).toEqual([]);
      await prisma.agent_work.updateMany({
        where: { agent_id: id },
        data: { due_at: new Date(Date.now() + 60_000) },
      });
      const claims = await Promise.all([1, 2, 3].map(() => claim(before)));
      expect(claims.flat()).toEqual([id]);
      expect(await claim(new Date(Date.now() + 1000))).toEqual([id]);

      for (const role of ["ADMIN", "USER"] as const) {
        await prisma.user.create({
          data: {
            account_id: accountId,
            memberships: { create: { account_id: accountId, role } },
            name: role,
            email: `${randomUUID()}@db.spec`,
          },
        });
      }
      expect(
        (await agents.listAdmins(accountId)).map(({ name }) => name),
      ).toEqual(["ADMIN"]);
    });
  },
);
