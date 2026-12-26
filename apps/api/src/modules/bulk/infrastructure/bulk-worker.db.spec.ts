import { CreateCustomFieldTemplateUseCase } from "@modules/custom-fields/application/use-case/templates";
import { CreateCustomFieldTemplateDTOSchema } from "@modules/custom-fields/application/dto/custom-field.dto";
import { randomUUID } from "node:crypto";
import { container, DI_TOKENS } from "@core/container";
import { prisma } from "@core/database/prisma/prisma-client";
import { PgBossJobQueue } from "@core/provider/queue";
import { mockLoggerProvider } from "@test/mocks";
import { noTestDatabase } from "@test/database";
import { PrismaPipelineGroupsRepository } from "@modules/pipeline/infrastructure/repository/prisma-pipeline-groups.repository";
import { PrismaPipelinesRepository } from "@modules/pipeline/infrastructure/repository/prisma-pipelines.repository";
import { BulkContactsUseCase } from "@modules/contacts/application/use-case/contacts";
import { BulkOperations } from "../application/bulk-operations";
import { processTurn, startBulkJobs } from "./bulk-worker";

describe.skipIf(noTestDatabase)("durable CRM operations", () => {
  const service = container.resolve(BulkOperations);
  const logger = mockLoggerProvider();
  let accountId: string, userId: string, id: string;
  beforeEach(async () => {
    accountId = randomUUID();
    userId = randomUUID();
    await prisma.account.create({
      data: { id: accountId, name: "queue spec" },
    });
    await prisma.user.create({
      data: {
        id: userId,
        account_id: accountId,
        name: "Test",
        email: userId + "@example.org",
        memberships: { create: { account_id: accountId, role: "ADMIN" } },
      },
    });
    id = (
      await prisma.contact.create({
        data: { account_id: accountId, name: "Ana", source: "MANUAL" },
      })
    ).id;
    container.registerInstance(DI_TOKENS.JobQueue, {
      enqueue: vi.fn().mockResolvedValue(undefined),
    });
  });
  afterEach(async () => {
    vi.restoreAllMocks();
    await prisma.account.delete({ where: { id: accountId } });
  });
  it("rolls back a write interrupted before the checkpoint, retries and skips permanent refusals", async () => {
    const op = await service.submit(
      { accountId, userId },
      {
        type: "contacts",
        input: { contactIds: [id, randomUUID()], action: "delete" },
      },
    );
    const real = BulkContactsUseCase.prototype.execute;
    vi.spyOn(BulkContactsUseCase.prototype, "execute").mockImplementationOnce(
      async function (this: BulkContactsUseCase, input) {
        await real.call(this, input);
        throw new Error("interrupted");
      },
    );
    await processTurn(accountId, logger);
    expect(await service.get({ accountId, userId }, op.id)).toMatchObject({
      status: "retrying",
      processed: 0,
      attempts: 1,
    });
    expect(
      (await prisma.contact.findUniqueOrThrow({ where: { id } })).deleted_at,
    ).toBeNull();
    await prisma.bulk_operation.update({
      where: { id: op.id },
      data: { retry_at: new Date(0) },
    });
    await processTurn(accountId, logger);
    expect(await service.get({ accountId, userId }, op.id)).toMatchObject({
      status: "partial",
      processed: 2,
      failed: 1,
    });
    await expect(
      service.get({ accountId, userId: randomUUID() }, op.id),
    ).rejects.toMatchObject({ statusCode: 404 });
  });
  it("commits only one deal and history event on duplicate delivery", async () => {
    const group = await new PrismaPipelineGroupsRepository().create(accountId, {
      name: "Geral",
      color: "gray",
      emoji: "🚀",
    });
    const { pipeline, stages } = await new PrismaPipelinesRepository().create(
      accountId,
      { groupId: group.id, name: "Inbound" },
    );
    const op = await service.importDeals({ accountId, userId }, pipeline.id, {
      stageId: stages[0]!.id,
      contactIds: [id],
    });
    await Promise.all([
      processTurn(accountId, logger),
      processTurn(accountId, logger),
    ]);
    expect(await service.get({ accountId, userId }, op.id)).toMatchObject({
      status: "completed",
      processed: 1,
    });
    expect(await prisma.deal.count({ where: { account_id: accountId } })).toBe(
      1,
    );
    expect(
      await prisma.crm_event.count({ where: { account_id: accountId } }),
    ).toBe(1);
    const deal = await prisma.deal.findFirstOrThrow({
      where: { account_id: accountId },
    });
    const status = await service.submit(
      { accountId, userId },
      {
        type: "deals",
        pipelineId: pipeline.id,
        input: { ids: [deal.id], action: "status", status: "WON" },
      },
    );
    await processTurn(accountId, logger);
    expect(await service.get({ accountId, userId }, status.id)).toMatchObject({
      status: "completed",
    });
    expect(
      (await prisma.deal.findUniqueOrThrow({ where: { id: deal.id } })).status,
    ).toBe("WON");
  });
  it("runs link, unlink and subsequent work in account order", async () => {
    const template = await container
      .resolve(CreateCustomFieldTemplateUseCase)
      .execute({
        accountId,
        ...CreateCustomFieldTemplateDTOSchema.parse({
          name: "Cadastro",
          fields: [{ label: "Email", type: "TEXT" }],
        }),
      });
    const owner = { accountId, userId };
    for (const action of ["link", "unlink"] as const) {
      await service.submit(owner, {
        type: "template",
        action,
        templateId: template.id,
        ids: [id],
        kind: "contact",
        updatedAt: template.updatedAt,
      });
    }
    for (const expected of [1, 0]) {
      await processTurn(accountId, logger);
      expect(
        await prisma.contact_custom_template.count({
          where: { account_id: accountId, deleted_at: null },
        }),
      ).toBe(expected);
    }
  });
  it("stops retrying after three retries and continues with the next record", async () => {
    const op = await service.submit(
      { accountId, userId },
      {
        type: "contacts",
        input: { action: "delete", contactIds: [randomUUID(), id] },
      },
    );
    const write = vi.spyOn(BulkContactsUseCase.prototype, "execute");
    for (let i = 0; i < 4; i++)
      write.mockRejectedValueOnce(new Error("offline"));
    for (let i = 1; i <= 3; i++) {
      await processTurn(accountId, logger);
      expect(await service.get({ accountId, userId }, op.id)).toMatchObject({
        status: "retrying",
        processed: 0,
        attempts: i,
      });
      await prisma.bulk_operation.update({
        where: { id: op.id },
        data: { retry_at: new Date(0) },
      });
    }
    await processTurn(accountId, logger);
    expect(write).toHaveBeenCalledTimes(5);
    expect(await service.get({ accountId, userId }, op.id)).toMatchObject({
      status: "partial",
      processed: 2,
      failed: 1,
    });
  });
  it("queues a contact import once per action and retains the report without the source rows", async () => {
    const agent = await prisma.agent.create({
      data: {
        account_id: accountId,
        key: randomUUID(),
        name: "Importer",
        source: "MCP",
      },
    });
    const owner = { accountId, agentId: agent.id, aiActionId: randomUUID() };
    const rows = [
      { email: "demo@example.org", name: "Demo", tags: ["VIP"] },
      { email: "demo@example.org", name: "Different" },
      { email: "invalid" },
    ];
    const op = await service.importContacts(owner, rows);
    expect((await service.importContacts(owner, rows)).id).toBe(op.id);
    await processTurn(accountId, logger);
    const result = await service.get(owner, owner.aiActionId);
    expect(result).toMatchObject({
      status: "partial",
      processed: 2,
      failed: 1,
      report: {
        created: 1,
        updated: 0,
        kept: [{ index: 0, fields: ["name"] }],
        rejected: [{ index: 2 }],
      },
    });
    const saved = await prisma.bulk_operation.findUniqueOrThrow({
      where: { id: op.id },
    });
    expect(JSON.stringify(saved.payload)).not.toContain("demo@example.org");
    expect(
      await prisma.contact_tag.count({ where: { account_id: accountId } }),
    ).toBe(1);
  });
  it("rechecks membership before deletion", async () => {
    const op = await service.submit(
      { accountId, userId },
      { type: "contacts", input: { contactIds: [id], action: "delete" } },
    );
    await prisma.account_membership.updateMany({
      where: { account_id: accountId },
      data: { deleted_at: new Date() },
    });
    await processTurn(accountId, logger);
    expect(await service.get({ accountId, userId }, op.id)).toMatchObject({
      status: "failed",
      failed: 1,
    });
    expect(
      (await prisma.contact.findUniqueOrThrow({ where: { id } })).deleted_at,
    ).toBeNull();
  });
  it("resumes several turns from pg-boss after the submitting process stops", async () => {
    const tag = await prisma.tag.create({
      data: { account_id: accountId, label: "VIP", color: "blue" },
    });
    const ids = Array.from({ length: 45 }, () => randomUUID());
    await prisma.contact.createMany({
      data: ids.map((id) => ({
        id,
        account_id: accountId,
        name: "Test",
        source: "MANUAL" as const,
      })),
    });
    const producer = new PgBossJobQueue(logger),
      worker = new PgBossJobQueue(logger);
    try {
      container.registerInstance(DI_TOKENS.JobQueue, producer);
      const op = await service.submit(
        { accountId, userId },
        {
          type: "contacts",
          input: { contactIds: ids, action: "addTag", tagId: tag.id },
        },
      );
      await producer.stop();
      container.registerInstance(DI_TOKENS.JobQueue, worker);
      await startBulkJobs(worker, logger);
      await vi.waitFor(
        async () =>
          expect(await service.get({ accountId, userId }, op.id)).toMatchObject(
            { status: "completed", processed: 45 },
          ),
        { timeout: 18000 },
      );
      expect(
        await prisma.contact_tag.count({ where: { account_id: accountId } }),
      ).toBe(45);
    } finally {
      await producer.stop();
      await worker.stop();
    }
  }, 25000);
});
