import { prisma } from "@core/database/prisma/prisma-client";
import { sqlStateOf } from "@core/database/prisma/prisma-error-mapper";
import { inTransaction } from "@core/database/transaction";
import { ErrorCodes } from "@shared/error/error-codes";
import { noTestDatabase } from "@test/database";
import type { PipelineStage } from "@modules/pipeline/domain/entity/pipeline-stage.entity";
import { PrismaDealsRepository } from "./prisma-deals.repository";
import { PrismaPipelineGroupsRepository } from "./prisma-pipeline-groups.repository";
import { PrismaPipelinesRepository } from "./prisma-pipelines.repository";
import { PrismaPipelineStagesRepository } from "./prisma-pipeline-stages.repository";

const sqlState = async (work: Promise<unknown>): Promise<string | null> => {
  try {
    await work;
    return null;
  } catch (error) {
    return sqlStateOf(error);
  }
};

describe.skipIf(noTestDatabase)("pipeline repositories (Postgres)", () => {
  const groups = new PrismaPipelineGroupsRepository();
  const pipelines = new PrismaPipelinesRepository();
  const stages = new PrismaPipelineStagesRepository();
  const deals = new PrismaDealsRepository();

  let accountId: string;
  let otherAccountId: string;
  let pipelineId: string;
  let base: PipelineStage;
  let done: PipelineStage;
  let contactId: string;

  const newContact = async (account = accountId) =>
    (
      await prisma.contact.create({
        data: { account_id: account, name: "Ana", source: "MANUAL" },
      })
    ).id;

  const newStage = (
    position: number,
    kind: "CUSTOM" | "ENTRY" | "EXIT" = "CUSTOM",
  ) =>
    prisma.pipeline_stage.create({
      data: {
        account_id: accountId,
        pipeline_id: pipelineId,
        name: `Etapa ${position}`,
        color: "blue",
        kind,
        position,
      },
    });

  beforeEach(async () => {
    accountId = (await prisma.account.create({ data: { name: "db spec" } })).id;
    otherAccountId = (await prisma.account.create({ data: { name: "other" } }))
      .id;
    const group = await groups.create(accountId, {
      name: "Geral",
      color: "gray",
      emoji: "🚀",
    });
    const created = await pipelines.create(accountId, {
      groupId: group.id,
      name: "Inbound",
    });
    pipelineId = created.pipeline.id;
    [base, done] = created.stages as [PipelineStage, PipelineStage];
    contactId = await newContact();
  });

  afterEach(async () => {
    // The account takes everything with it, NO ACTION foreign keys included.
    await prisma.account.deleteMany({
      where: { id: { in: [accountId, otherAccountId] } },
    });
  });

  it("creates a pipeline with Base and Concluído, after the group's last", async () => {
    expect(base.toJSON()).toMatchObject({
      name: "Base",
      kind: "ENTRY",
      position: 0,
    });
    expect(done.toJSON()).toMatchObject({
      name: "Concluído",
      kind: "EXIT",
      position: 1,
    });
    const [group] = await groups.list(accountId);
    const second = await pipelines.create(accountId, {
      groupId: group!.id,
      name: "Indicações",
    });
    expect(second.pipeline.toJSON().position).toBe(1);
    expect(await stages.listByPipeline(otherAccountId, pipelineId)).toEqual([]);
  });

  it("keeps group and pipeline names unique per account, whatever the case", async () => {
    await expect(
      groups.create(accountId, { name: "GERAL", color: "red", emoji: "🔥" }),
    ).rejects.toMatchObject({ code: ErrorCodes.PIPELINE_GROUP_NAME_TAKEN });
    const [group] = await groups.list(accountId);
    await expect(
      pipelines.create(accountId, { groupId: group!.id, name: "inbound" }),
    ).rejects.toMatchObject({ code: ErrorCodes.PIPELINE_NAME_TAKEN });
    const other = await groups.create(otherAccountId, {
      name: "Geral",
      color: "gray",
      emoji: "🚀",
    });
    expect(other.position).toBe(0);
  });

  it("keeps one default group per account", async () => {
    await prisma.pipeline_group.updateMany({
      where: { account_id: accountId },
      data: { is_default: true },
    });
    const second = prisma.pipeline_group.create({
      data: {
        account_id: accountId,
        name: "Outro",
        color: "red",
        emoji: "🔥",
        position: 1,
        is_default: true,
      },
    });
    expect(await sqlState(second)).toBe("23505");
  });

  it("keeps one Base, first, and one Concluído per pipeline", async () => {
    expect(await sqlState(newStage(0, "ENTRY"))).toBe("23505");
    expect(await sqlState(newStage(6, "EXIT"))).toBe("23505");
    await prisma.pipeline_stage.delete({ where: { id: base.id } });
    expect(await sqlState(newStage(3, "ENTRY"))).toBe("23514");
  });

  it("swaps two stage positions inside one transaction", async () => {
    const two = await newStage(2);
    const three = await newStage(3);
    await inTransaction(async (tx) => {
      await tx.pipeline_stage.update({
        where: { id: two.id },
        data: { position: 3 },
      });
      await tx.pipeline_stage.update({
        where: { id: three.id },
        data: { position: 2 },
      });
    });
    expect(await sqlState(newStage(3))).toBe("23505");
  });

  it("orders a stage byte by byte, like deal-position", async () => {
    for (const position of ["a1", "a0V", "Zz", "a0"]) {
      await deals.create(accountId, {
        stage: base,
        contactId,
        position,
        tagIds: [],
      });
    }
    const listed = await deals.listByStage(accountId, base.id);
    expect(listed.map((deal) => deal.position)).toEqual([
      "Zz",
      "a0",
      "a0V",
      "a1",
    ]);
    expect(new Set(listed.map((deal) => deal.contactId))).toEqual(
      new Set([contactId]),
    );
    const duplicate = deals.create(accountId, {
      stage: base,
      contactId,
      position: "a0",
      tagIds: [],
    });
    await expect(duplicate).rejects.toMatchObject({ statusCode: 409 });
    expect(await deals.listByStage(otherAccountId, base.id)).toEqual([]);
  });

  it("keeps the deal's own tags", async () => {
    const tag = await prisma.tag.create({
      data: { account_id: accountId, label: "VIP", color: "pink" },
    });
    const deal = await deals.create(accountId, {
      stage: base,
      contactId,
      position: "a0",
      tagIds: [tag.id],
    });
    expect((await deals.findById(accountId, deal.id))?.toJSON().tagIds).toEqual(
      [tag.id],
    );
    expect(await deals.findById(otherAccountId, deal.id)).toBeNull();
  });

  it("never links a deal to another account's data or another pipeline's stage", async () => {
    const foreignContact = await newContact(otherAccountId);
    const foreign = prisma.deal.create({
      data: {
        account_id: accountId,
        pipeline_id: pipelineId,
        stage_id: base.id,
        contact_id: foreignContact,
        position: "a0",
      },
    });
    expect(await sqlState(foreign)).toBe("23503");

    const [group] = await groups.list(accountId);
    const other = await pipelines.create(accountId, {
      groupId: group!.id,
      name: "Eventos",
    });
    const crossed = prisma.deal.create({
      data: {
        account_id: accountId,
        pipeline_id: pipelineId,
        stage_id: other.stages[0]!.id,
        contact_id: contactId,
        position: "a0",
      },
    });
    expect(await sqlState(crossed)).toBe("23503");
  });

  it("saves a close and keeps the closed fields consistent", async () => {
    const custom = (await stages.listByPipeline(accountId, pipelineId))[0]!;
    const deal = await deals.create(accountId, {
      stage: custom,
      contactId,
      position: "a0",
      tagIds: [],
    });
    const closed = deal.close("LOST", done, "a0", "Preço", new Date());
    const saved = await deals.saveState(accountId, deal.id, closed.state);
    expect(saved?.toJSON()).toMatchObject({
      status: "LOST",
      stageId: done.id,
      lostReason: "Preço",
    });
    expect(
      await deals.saveState(otherAccountId, deal.id, closed.state),
    ).toBeNull();

    const openWithDate = prisma.deal.update({
      where: { id: deal.id },
      data: { status: "OPEN", stage_id: base.id, lost_reason: null },
    });
    expect(await sqlState(openWithDate)).toBe("23514");
    const wonWithReason = prisma.deal.update({
      where: { id: deal.id },
      data: { status: "WON" },
    });
    expect(await sqlState(wonWithReason)).toBe("23514");
  });

  it("keeps a stage with deals, and forgets a deleted stage to reopen in", async () => {
    const row = await newStage(2);
    const custom = (await stages.listByPipeline(accountId, pipelineId)).find(
      (stage) => stage.id === row.id,
    )!;
    const open = await deals.create(accountId, {
      stage: custom,
      contactId,
      position: "a0",
      tagIds: [],
    });
    expect(
      await sqlState(
        prisma.pipeline_stage.delete({ where: { id: custom.id } }),
      ),
    ).toBe("23503");

    const closed = open.close("WON", done, "a0", null, new Date());
    await deals.saveState(accountId, open.id, closed.state);
    await prisma.pipeline_stage.delete({ where: { id: custom.id } });
    expect(
      (await deals.findById(accountId, open.id))?.reopenStageId,
    ).toBeNull();
  });

  it("deletes a pipeline with its stages and deals", async () => {
    const deal = await deals.create(accountId, {
      stage: base,
      contactId,
      position: "a0",
      tagIds: [],
    });
    await prisma.pipeline.delete({ where: { id: pipelineId } });
    expect(await deals.findById(accountId, deal.id)).toBeNull();
    expect(await deals.delete(accountId, deal.id)).toBe(false);
  });

  it("never starts a deal in Concluído or for a contact that is gone", async () => {
    await expect(
      deals.create(accountId, {
        stage: done,
        contactId,
        position: "a0",
        tagIds: [],
      }),
    ).rejects.toMatchObject({ code: ErrorCodes.DEAL_STATUS_STAGE_MISMATCH });
    const gone = await newContact();
    await prisma.contact.update({
      where: { id: gone },
      data: { deleted_at: new Date() },
    });
    for (const contact of [gone, await newContact(otherAccountId)]) {
      await expect(
        deals.create(accountId, {
          stage: base,
          contactId: contact,
          position: "a0",
          tagIds: [],
        }),
      ).rejects.toMatchObject({ code: ErrorCodes.CONTACT_NOT_FOUND });
    }
  });

  it("waits for a delete of the contact running now, and then makes no deal", async () => {
    let locked!: () => void;
    let release!: () => void;
    const holding = new Promise<void>((resolve) => (locked = resolve));
    const released = new Promise<void>((resolve) => (release = resolve));
    // What a delete holds: the contact's row lock, its trigger already run.
    const deletion = inTransaction(async (tx) => {
      await tx.contact.update({
        where: { id: contactId },
        data: { deleted_at: new Date() },
      });
      locked();
      await released;
    });
    await holding;
    const creating = deals.create(accountId, {
      stage: base,
      contactId,
      position: "a0",
      tagIds: [],
    });
    await new Promise((resolve) => setTimeout(resolve, 200));
    release();
    await deletion;

    await expect(creating).rejects.toMatchObject({
      code: ErrorCodes.CONTACT_NOT_FOUND,
    });
    expect(await prisma.deal.count({ where: { contact_id: contactId } })).toBe(
      0,
    );
  });
});
