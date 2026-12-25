import {
  SYSTEM_ORIGIN,
  userOrigin,
} from "@modules/activity/domain/value-object/actor";
import { prisma } from "@core/database/prisma/prisma-client";
import { ErrorCodes } from "@shared/error/error-codes";
import { noTestDatabase } from "@test/database";
import type { PipelineStage } from "@modules/pipeline/domain/entity/pipeline-stage.entity";
import { PrismaDealsRepository } from "./prisma-deals.repository";
import { PrismaPipelineGroupsRepository } from "./prisma-pipeline-groups.repository";
import { PrismaPipelinesRepository } from "./prisma-pipelines.repository";
import { PrismaPipelineStagesRepository } from "./prisma-pipeline-stages.repository";

describe.skipIf(noTestDatabase)("pipeline stages save (Postgres)", () => {
  const groups = new PrismaPipelineGroupsRepository();
  const pipelines = new PrismaPipelinesRepository();
  const stages = new PrismaPipelineStagesRepository();
  const deals = new PrismaDealsRepository();
  let accountId: string;
  let otherAccountId: string;
  let pipelineId: string;
  let base: PipelineStage;

  /** At the top of `stage`. */
  const newDeal = async (stage: PipelineStage) => {
    const contact = await prisma.contact.create({
      data: { account_id: accountId, name: "Ana", source: "MANUAL" },
    });
    return (await deals.create(accountId, {
      pipelineId: stage.pipelineId,
      stageId: stage.id,
      contactId: contact.id,
      tagIds: [],
    }))!;
  };

  beforeEach(async () => {
    accountId = (await prisma.account.create({ data: { name: "db spec" } })).id;
    otherAccountId = (await prisma.account.create({ data: { name: "other" } }))
      .id;
    const group = await groups.ensureDefault(accountId);
    const created = await pipelines.create(accountId, {
      groupId: group.id,
      name: "Inbound",
    });
    pipelineId = created.pipeline.id;
    base = created.stages[0]!;
  });

  afterEach(async () => {
    await prisma.account.deleteMany({
      where: { id: { in: [accountId, otherAccountId] } },
    });
  });

  it("creates, reorders and renames in one save, Concluído always last", async () => {
    const first = (await stages.save(
      accountId,
      pipelineId,
      [
        { name: "Contato", color: "blue" },
        { name: "Proposta", color: "pink" },
      ],
      SYSTEM_ORIGIN,
    ))!;
    const [, contato, proposta] = first;
    const second = (await stages.save(
      accountId,
      pipelineId,
      [
        { id: proposta!.id, name: "Proposta", color: "pink" },
        { name: "Reunião", color: "teal" },
        { id: contato!.id, name: "Primeiro contato", color: "blue" },
      ],
      SYSTEM_ORIGIN,
    ))!;
    expect(second.map((stage) => [stage.name, stage.position])).toEqual([
      ["Base", 0],
      ["Proposta", 1],
      ["Reunião", 2],
      ["Primeiro contato", 3],
      ["Concluído", 4],
    ]);
  });

  it("sends a deleted stage's deals to the end of Base, and forgets it as a reopen stage", async () => {
    const [, contato, proposta, done] = (await stages.save(
      accountId,
      pipelineId,
      [
        { name: "Contato", color: "blue" },
        { name: "Proposta", color: "pink" },
      ],
      SYSTEM_ORIGIN,
    ))!;
    const inBase = await newDeal(base);
    const b = await newDeal(proposta!);
    const a = await newDeal(contato!);
    const won = await newDeal(contato!);
    await deals.changeStatus(
      accountId,
      won.id,
      { status: "WON", lostReason: null },
      new Date(),
    );

    const saved = (await stages.save(
      accountId,
      pipelineId,
      [],
      SYSTEM_ORIGIN,
    ))!;

    expect(saved.map((stage) => stage.name)).toEqual(["Base", "Concluído"]);
    const column = await deals.listByStage(accountId, base.id);
    expect(column.map((deal) => deal.id)).toEqual([inBase.id, a.id, b.id]);
    expect((await deals.findById(accountId, won.id))?.reopenStageId).toBeNull();
    const counts = await stages.countDeals(accountId, pipelineId);
    expect(counts.get(base.id)).toBe(3);
    expect(counts.get(done!.id)).toBe(1);
  });

  it("runs two saves at the same time one after the other", async () => {
    await Promise.all([
      stages.save(
        accountId,
        pipelineId,
        [{ name: "A", color: "blue" }],
        SYSTEM_ORIGIN,
      ),
      stages.save(
        accountId,
        pipelineId,
        [
          { name: "B", color: "red" },
          { name: "C", color: "red" },
        ],
        SYSTEM_ORIGIN,
      ),
    ]);
    const final = await stages.listByPipeline(accountId, pipelineId);
    expect(final.map((stage) => stage.position)).toEqual(
      final.map((_, index) => index),
    );
    expect(final.at(-1)?.kind).toBe("EXIT");
  });

  it("is nothing for another account, and refuses another pipeline's stage", async () => {
    expect(
      await stages.save(otherAccountId, pipelineId, [], SYSTEM_ORIGIN),
    ).toBeNull();
    const group = await groups.ensureDefault(accountId);
    const other = await pipelines.create(accountId, {
      groupId: group.id,
      name: "Eventos",
    });
    const [, foreign] = (await stages.save(
      accountId,
      other.pipeline.id,
      [{ name: "X", color: "blue" }],
      SYSTEM_ORIGIN,
    ))!;
    await expect(
      stages.save(
        accountId,
        pipelineId,
        [{ id: foreign!.id, name: "X", color: "blue" }],
        SYSTEM_ORIGIN,
      ),
    ).rejects.toMatchObject({ code: ErrorCodes.PIPELINE_STAGE_NOT_FOUND });
  });

  it("logs the move of each deal of a stage that goes, and the end of each deal of a pipeline that goes", async () => {
    const [, gone] = (await stages.save(
      accountId,
      pipelineId,
      [{ name: "Contato", color: "blue" }],
      SYSTEM_ORIGIN,
    ))!;
    const [moved, stayed] = [await newDeal(gone!), await newDeal(base)];
    const lines = async (type: string) =>
      prisma.account_event.findMany({
        where: { account_id: accountId, type },
        orderBy: { deal_id: "asc" },
      });

    await stages.save(accountId, pipelineId, [], userOrigin("u-1"));
    const moves = await lines("deal.stage_moved");
    expect(moves).toEqual([
      expect.objectContaining({
        deal_id: moved.id,
        contact_id: moved.contactId,
        pipeline_id: pipelineId,
        actor_user_id: "u-1",
        batch_id: expect.any(String),
        payload: {
          fromStageId: gone!.id,
          fromStageName: "Contato",
          toStageId: base.id,
          toStageName: base.name,
        },
      }),
    ]);

    expect(
      await pipelines.delete(otherAccountId, pipelineId, SYSTEM_ORIGIN),
    ).toBe(false);
    expect(await lines("deal.removed")).toEqual([]);
    expect(
      await pipelines.delete(accountId, pipelineId, userOrigin("u-1")),
    ).toBe(true);
    const removed = await lines("deal.removed");
    expect(removed.map(({ deal_id }) => deal_id)).toEqual(
      [moved.id, stayed.id].sort(),
    );
    expect(new Set(removed.map(({ batch_id }) => batch_id)).size).toBe(1);
    expect(removed[0]).toMatchObject({
      actor_user_id: "u-1",
      batch_id: expect.any(String),
      payload: { pipelineName: "Inbound", stageName: base.name },
    });
  });
});
