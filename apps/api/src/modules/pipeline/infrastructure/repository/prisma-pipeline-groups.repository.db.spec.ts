import { SYSTEM_ORIGIN } from "@modules/activity/domain/value-object/actor";
import { prisma } from "@core/database/prisma/prisma-client";
import { ErrorCodes } from "@shared/error/error-codes";
import { noTestDatabase } from "@test/database";
import { PrismaPipelineGroupsRepository } from "./prisma-pipeline-groups.repository";
import { PrismaPipelinesRepository } from "./prisma-pipelines.repository";

describe.skipIf(noTestDatabase)("groups and origins (Postgres)", () => {
  const groups = new PrismaPipelineGroupsRepository();
  const pipelines = new PrismaPipelinesRepository();
  let accountId: string;

  beforeEach(async () => {
    accountId = (await prisma.account.create({ data: { name: "db spec" } })).id;
  });

  afterEach(async () => {
    await prisma.account.delete({ where: { id: accountId } });
  });

  it("makes one default group, even on visits at the same time", async () => {
    const made = await Promise.all(
      Array.from({ length: 5 }, () => groups.ensureDefault(accountId)),
    );
    expect(new Set(made.map((group) => group.id)).size).toBe(1);
    expect(made[0]?.toJSON()).toMatchObject({ name: "Geral", isDefault: true });
    expect(
      await prisma.pipeline_group.count({ where: { account_id: accountId } }),
    ).toBe(1);
  });

  it("turns a group already named like the default one into it", async () => {
    await groups.create(accountId, {
      name: "geral",
      color: "red",
      emoji: "🔥",
    });
    const main = await groups.ensureDefault(accountId);
    expect(main.toJSON()).toMatchObject({ name: "geral", isDefault: true });
  });

  it("lists the default first, and renames with the name still unique", async () => {
    const sales = await groups.create(accountId, {
      name: "Vendas",
      color: "teal",
      emoji: "💼",
    });
    const main = await groups.ensureDefault(accountId);
    expect((await groups.list(accountId)).map((group) => group.id)).toEqual([
      main.id,
      sales.id,
    ]);
    await expect(
      groups.update(accountId, sales.id, { name: "GERAL" }),
    ).rejects.toMatchObject({ code: ErrorCodes.PIPELINE_GROUP_NAME_TAKEN });
    expect(
      await groups.update("00000000-0000-0000-0000-000000000000", sales.id, {
        name: "X",
      }),
    ).toBeNull();
  });

  it("moves a deleted group's origins after the default group's, then deletes it", async () => {
    const main = await groups.ensureDefault(accountId);
    const sales = await groups.create(accountId, {
      name: "Vendas",
      color: "teal",
      emoji: "💼",
    });
    await pipelines.create(accountId, { groupId: main.id, name: "Geral 1" });
    const a = await pipelines.create(accountId, {
      groupId: sales.id,
      name: "A",
    });
    const b = await pipelines.create(accountId, {
      groupId: sales.id,
      name: "B",
    });

    expect(await groups.delete(accountId, sales.id, main.id)).toBe(true);
    // The default group is refused before anything moves.
    expect(await groups.delete(accountId, main.id, main.id)).toBe(false);

    const moved = await prisma.pipeline.findMany({
      where: { id: { in: [a.pipeline.id, b.pipeline.id] } },
      orderBy: { position: "asc" },
    });
    expect(moved.map((row) => [row.name, row.group_id, row.position])).toEqual([
      ["A", main.id, 1],
      ["B", main.id, 2],
    ]);
  });

  it("counts deals and stages, moves an origin to another group's end, and deletes it", async () => {
    const main = await groups.ensureDefault(accountId);
    const sales = await groups.create(accountId, {
      name: "Vendas",
      color: "teal",
      emoji: "💼",
    });
    await pipelines.create(accountId, { groupId: sales.id, name: "Eventos" });
    const { pipeline, stages } = await pipelines.create(accountId, {
      groupId: main.id,
      name: "Inbound",
    });
    const contact = await prisma.contact.create({
      data: { account_id: accountId, name: "Ana", source: "MANUAL" },
    });
    await prisma.deal.create({
      data: {
        account_id: accountId,
        pipeline_id: pipeline.id,
        stage_id: stages[0]!.id,
        contact_id: contact.id,
        position: "a0",
      },
    });
    const summary = (await pipelines.listSummaries(accountId)).find(
      (row) => row.pipeline.id === pipeline.id,
    );
    expect(summary).toMatchObject({ dealCount: 1, stageCount: 2 });

    const moved = await pipelines.update(accountId, pipeline.id, {
      groupId: sales.id,
      name: "Indicações",
    });
    expect(moved?.toJSON()).toMatchObject({
      groupId: sales.id,
      position: 1,
      name: "Indicações",
    });
    await expect(
      pipelines.update(accountId, pipeline.id, { name: "eventos" }),
    ).rejects.toMatchObject({ code: ErrorCodes.PIPELINE_NAME_TAKEN });
    expect(await pipelines.delete(accountId, pipeline.id, SYSTEM_ORIGIN)).toBe(
      true,
    );
    expect(
      await prisma.deal.count({ where: { pipeline_id: pipeline.id } }),
    ).toBe(0);
  });

  it("says the group is gone when it was deleted before an origin got into it", async () => {
    const main = await groups.ensureDefault(accountId);
    const gone = await groups.create(accountId, {
      name: "Feiras",
      color: "red",
      emoji: "🎪",
    });
    const { pipeline } = await pipelines.create(accountId, {
      groupId: main.id,
      name: "Inbound",
    });
    await prisma.pipeline_group.delete({ where: { id: gone.id } });

    await expect(
      pipelines.create(accountId, { groupId: gone.id, name: "Eventos" }),
    ).rejects.toMatchObject({ code: ErrorCodes.PIPELINE_GROUP_NOT_FOUND });
    await expect(
      pipelines.update(accountId, pipeline.id, { groupId: gone.id }),
    ).rejects.toMatchObject({ code: ErrorCodes.PIPELINE_GROUP_NOT_FOUND });
  });
});
