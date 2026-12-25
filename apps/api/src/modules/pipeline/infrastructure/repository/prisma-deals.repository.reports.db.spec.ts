import { randomUUID } from "node:crypto";
import { appendAccountEvents } from "@core/database/append-account-event";
import { prisma } from "@core/database/prisma/prisma-client";
import { SYSTEM_ORIGIN } from "@modules/activity/domain/value-object/actor";
import { PrismaAccountEventsRepository } from "@modules/activity/infrastructure/repository/prisma-account-events.repository";
import type { PipelineStage } from "@modules/pipeline/domain/entity/pipeline-stage.entity";
import { noTestDatabase } from "@test/database";
import { PrismaDealsRepository } from "./prisma-deals.repository";
import { PrismaPipelineGroupsRepository } from "./prisma-pipeline-groups.repository";
import { PrismaPipelinesRepository } from "./prisma-pipelines.repository";

describe.skipIf(noTestDatabase)("pipeline reports (Postgres)", () => {
  const groups = new PrismaPipelineGroupsRepository();
  const pipelines = new PrismaPipelinesRepository();
  const deals = new PrismaDealsRepository();
  const events = new PrismaAccountEventsRepository();

  let accountId: string;
  let otherAccountId: string;
  let pipelineId: string;
  let base: PipelineStage;
  let done: PipelineStage;
  let contactId: string;

  const day = (n: number) => new Date(Date.UTC(2026, 0, n, 12));
  const period = { from: day(1), to: day(31) };

  const setup = async (account: string) => {
    const group = await groups.create(account, {
      name: "Geral",
      color: "gray",
      emoji: "🚀",
    });
    const created = await pipelines.create(account, {
      groupId: group.id,
      name: "Inbound",
    });
    const contact = await prisma.contact.create({
      data: { account_id: account, name: "Ana", source: "MANUAL" },
    });
    return { ...created, contactId: contact.id };
  };

  /** A deal created on `createdOn`, closed when asked. */
  const deal = async (
    valueCents: number | null,
    createdOn: Date,
    close?: { status: "WON" | "LOST"; reason?: string; on: Date },
  ) => {
    const created = (await deals.create(accountId, {
      pipelineId,
      stageId: base.id,
      contactId,
      tagIds: [],
      valueCents,
    }))!;
    await prisma.deal.update({
      where: { id: created.id },
      data: { created_at: createdOn },
    });
    if (close) {
      await deals.changeStatus(
        accountId,
        created.id,
        { status: close.status, lostReason: close.reason ?? null },
        close.on,
      );
    }
    return created;
  };

  const moved = (
    dealId: string,
    from: { id: string; name: string },
    to: { id: string; name: string },
    on: Date,
    account = accountId,
  ) =>
    prisma.$transaction((tx) =>
      appendAccountEvents(tx, {
        accountId: account,
        dealId,
        contactId,
        type: "deal.stage_moved",
        origin: SYSTEM_ORIGIN,
        payload: {
          fromStageId: from.id,
          fromStageName: from.name,
          toStageId: to.id,
          toStageName: to.name,
        },
        occurredAt: on,
      }),
    );

  beforeEach(async () => {
    accountId = (await prisma.account.create({ data: { name: "db spec" } })).id;
    otherAccountId = (await prisma.account.create({ data: { name: "other" } }))
      .id;
    const world = await setup(accountId);
    pipelineId = world.pipeline.id;
    [base, done] = world.stages as [PipelineStage, PipelineStage];
    contactId = world.contactId;
  });

  afterEach(async () => {
    await prisma.account.deleteMany({
      where: { id: { in: [accountId, otherAccountId] } },
    });
  });

  it("counts the open deals now and what was created and closed in the period", async () => {
    await deal(10_000, day(2));
    await deal(null, day(3));
    await deal(50_000, day(4), { status: "WON", on: day(10) });
    await deal(20_000, day(5), {
      status: "LOST",
      reason: "Preço",
      on: day(11),
    });
    await deal(5_000, day(5), { status: "LOST", reason: "Preço", on: day(12) });
    await deal(1_000, day(6), { status: "LOST", on: day(12) });
    await deal(99_000, new Date(Date.UTC(2025, 11, 1)), {
      status: "WON",
      on: new Date(Date.UTC(2025, 11, 20)),
    });
    await deal(77_000, day(7), {
      status: "LOST",
      reason: "Preço",
      on: day(31),
    });
    // Another account's deals are never read.
    const theirs = await setup(otherAccountId);
    await deals.create(otherAccountId, {
      pipelineId: theirs.pipeline.id,
      stageId: theirs.stages[0]!.id,
      contactId: theirs.contactId,
      tagIds: [],
      valueCents: 1,
    });

    const report = await deals.report(accountId, period);

    expect(report.open).toEqual([
      { pipelineId, stageId: base.id, deals: 2, valueCents: 10_000 },
    ]);
    expect(report.created).toEqual([{ pipelineId, deals: 7 }]);
    expect(
      [...report.closed].sort((a, b) => b.valueCents - a.valueCents),
    ).toEqual([
      {
        pipelineId,
        status: "WON",
        lostReason: null,
        deals: 1,
        valueCents: 50_000,
      },
      {
        pipelineId,
        status: "LOST",
        lostReason: "Preço",
        deals: 2,
        valueCents: 25_000,
      },
      {
        pipelineId,
        status: "LOST",
        lostReason: null,
        deals: 1,
        valueCents: 1_000,
      },
    ]);
  });

  it("answers an account with no deal", async () => {
    expect(await deals.report(accountId, period)).toEqual({
      open: [],
      closed: [],
      created: [],
    });
  });

  it("counts each deal once per move of the period, the most frequent first", async () => {
    const [d1, d2, d3] = [randomUUID(), randomUUID(), randomUUID()];
    await moved(d1, base, done, day(2));
    await moved(d1, base, done, day(3));
    await moved(d2, { id: base.id, name: "Nome novo" }, done, day(4));
    await moved(d3, done, base, day(5));
    await moved(randomUUID(), base, done, day(31));
    await moved(randomUUID(), base, done, day(6), otherAccountId);

    expect(await events.countStageMoves(accountId, period, 10)).toEqual([
      {
        fromStageId: base.id,
        fromStageName: "Nome novo",
        toStageId: done.id,
        toStageName: done.name,
        deals: 2,
      },
      {
        fromStageId: done.id,
        fromStageName: done.name,
        toStageId: base.id,
        toStageName: base.name,
        deals: 1,
      },
    ]);
    expect(await events.countStageMoves(accountId, period, 1)).toHaveLength(1);
  });
});
