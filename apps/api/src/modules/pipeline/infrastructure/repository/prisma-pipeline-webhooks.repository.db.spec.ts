import { SYSTEM_ORIGIN } from "@modules/activity/domain/value-object/actor";
import { prisma } from "@core/database/prisma/prisma-client";
import { ErrorCodes } from "@shared/error/error-codes";
import { noTestDatabase } from "@test/database";
import type { NewPipelineWebhookData } from "@modules/pipeline/domain/repository/pipeline-webhooks-repository.interface";
import { PrismaPipelineGroupsRepository } from "./prisma-pipeline-groups.repository";
import { PrismaPipelineStagesRepository } from "./prisma-pipeline-stages.repository";
import { PrismaPipelinesRepository } from "./prisma-pipelines.repository";
import { PrismaPipelineWebhooksRepository } from "./prisma-pipeline-webhooks.repository";

describe.skipIf(noTestDatabase)("pipeline webhooks (Postgres)", () => {
  const groups = new PrismaPipelineGroupsRepository();
  const pipelines = new PrismaPipelinesRepository();
  const webhooks = new PrismaPipelineWebhooksRepository();
  const stages = new PrismaPipelineStagesRepository();
  let accountId: string;
  let otherAccountId: string;
  let pipelineId: string;
  let otherPipelineId: string;
  let stageId: string;
  let n = 0;

  const data = (
    overrides: Partial<NewPipelineWebhookData> = {},
  ): NewPipelineWebhookData => ({
    publicId: `wh_dbspec${String(Date.now()).slice(-6)}${n++}`,
    pipelineId,
    name: "Site",
    mode: "CONTACT_AND_DEAL",
    stageId,
    fields: [
      { key: "lead.telefone", field: "phone" },
      { key: "email", field: "email" },
      {
        key: "cidade",
        kind: "contact",
        templateId: "template",
        fieldId: "field",
      },
    ],
    contactTagIds: [],
    dealTagIds: [],
    reuseContact: true,
    sealedToken: "sealed",
    ...overrides,
  });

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
    stageId = created.stages[0]!.id;
    otherPipelineId = (
      await pipelines.create(accountId, { groupId: group.id, name: "Outbound" })
    ).pipeline.id;
  });

  afterEach(async () => {
    await prisma.account.deleteMany({
      where: { id: { in: [accountId, otherAccountId] } },
    });
  });

  it("creates, reads back the form and the config, newest first", async () => {
    const first = (await webhooks.create(accountId, data(), 20))!;
    const second = (await webhooks.create(accountId, data(), 20))!;
    expect(first.toJSON(null)).toMatchObject({
      pipelineId,
      stageId,
      fields: data().fields,
      isActive: true,
      receivedCount: 0,
    });
    expect(await webhooks.findConfigInternal(first.publicId)).toEqual(
      first.config,
    );
    expect(
      (await webhooks.listByPipeline(accountId, pipelineId)).map((w) => w.id),
    ).toEqual([second.id, first.id]);
    expect(await webhooks.findById(otherAccountId, first.id)).toBeNull();
  });

  it("refuses another account's pipeline, and more than the limit even at once", async () => {
    expect(await webhooks.create(otherAccountId, data(), 20)).toBeNull();
    const results = await Promise.allSettled(
      Array.from({ length: 5 }, () => webhooks.create(accountId, data(), 3)),
    );
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(3);
    for (const r of results.filter((r) => r.status === "rejected")) {
      expect((r as PromiseRejectedResult).reason).toMatchObject({
        code: ErrorCodes.PIPELINE_WEBHOOK_LIMIT,
      });
    }
  });

  it("updates the whole form and moves it, counted in the pipeline it goes to", async () => {
    const hook = (await webhooks.create(accountId, data(), 20))!;
    await webhooks.create(accountId, data({ pipelineId: otherPipelineId }), 20);
    await expect(
      webhooks.update(
        accountId,
        hook.id,
        data({ pipelineId: otherPipelineId, stageId: null }),
        1,
      ),
    ).rejects.toMatchObject({ code: ErrorCodes.PIPELINE_WEBHOOK_LIMIT });
    const moved = await webhooks.update(
      accountId,
      hook.id,
      data({ pipelineId: otherPipelineId, stageId: null, mode: "CONTACT" }),
      20,
    );
    expect(moved?.toJSON(null)).toMatchObject({
      pipelineId: otherPipelineId,
      mode: "CONTACT",
      stageId: null,
      publicId: hook.publicId,
    });
    expect(
      await webhooks.update(otherAccountId, hook.id, data(), 20),
    ).toBeNull();
  });

  it("counts a submission of an active webhook only, leaving updated_at", async () => {
    const hook = (await webhooks.create(accountId, data(), 20))!;
    const at = new Date("2026-03-01T10:00:00Z");
    expect(await webhooks.recordReceiptInternal(hook.publicId, at)).toBe(
      "recorded",
    );
    const after = (await webhooks.findById(accountId, hook.id))!.toJSON(null);
    expect(after).toMatchObject({
      receivedCount: 1,
      lastReceivedAt: at.toISOString(),
      updatedAt: hook.toJSON(null).updatedAt,
    });

    await webhooks.setActive(accountId, hook.id, false);
    expect(await webhooks.recordReceiptInternal(hook.publicId, at)).toBe(
      "paused",
    );
    expect(await webhooks.recordReceiptInternal("wh_nobody", at)).toBe("gone");
  });

  it("goes with its pipeline, and a deleted stage only clears it", async () => {
    const saved = await stages.save(
      accountId,
      pipelineId,
      [{ name: "Qualificação", color: "blue" }],
      SYSTEM_ORIGIN,
    );
    const qualify = saved!.find(({ kind }) => kind === "CUSTOM")!;
    const hook = (await webhooks.create(
      accountId,
      data({ stageId: qualify.id }),
      20,
    ))!;
    await stages.save(accountId, pipelineId, [], SYSTEM_ORIGIN);
    expect((await webhooks.findById(accountId, hook.id))?.stageId).toBeNull();

    await pipelines.delete(accountId, pipelineId, SYSTEM_ORIGIN);
    expect(await webhooks.findConfigInternal(hook.publicId)).toBeNull();
    expect(
      await webhooks.recordReceiptInternal(hook.publicId, new Date()),
    ).toBe("gone");
  });

  it("deletes one of the account's and answers it", async () => {
    const hook = (await webhooks.create(accountId, data(), 20))!;
    expect(await webhooks.delete(otherAccountId, hook.id)).toBeNull();
    expect((await webhooks.delete(accountId, hook.id))?.publicId).toBe(
      hook.publicId,
    );
    expect(await webhooks.findById(accountId, hook.id)).toBeNull();
  });
});
