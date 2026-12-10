import type { PipelineWebhookProps } from "@modules/pipeline/domain/entity/pipeline-webhook.entity";
import { webhookWorld } from "@modules/pipeline/test/pipeline-world";
import { parsePhone } from "@modules/contacts/domain/value-object/phone";
import { ErrorCodes } from "@shared/error/error-codes";
import { TestPipelineWebhookUseCase } from "./test-pipeline-webhook.use-case";

describe("TestPipelineWebhookUseCase", () => {
  const setup = async (overrides: Partial<PipelineWebhookProps> = {}) => {
    const world = await webhookWorld();
    const webhook = world.webhooks.seed({
      pipelineId: world.pipelineId,
      mode: "CONTACT_AND_DEAL",
      stageId: world.qualify.id,
      fields: [
        { key: "nome", field: "name" },
        { key: "lead.telefone", field: "phone" },
        { key: "email", field: "email" },
      ],
      ...overrides,
    });
    const sut = new TestPipelineWebhookUseCase(
      world.webhooks,
      world.contacts,
      world.pipelines,
      world.stages,
    );
    const test = (payload: Record<string, unknown>) =>
      sut.execute({ accountId: "a", id: webhook.id, payload });
    return { ...world, webhook, sut, test };
  };

  const lead = {
    nome: "Ana",
    lead: { telefone: "48 99102-3381" },
    email: "ANA@exemplo.com",
    utm_source: "google",
  };

  it("shows what it would read and where the deal would go, and writes nothing", async () => {
    const { test, contacts, deals, webhooks, webhook } = await setup();
    expect(await test(lead)).toEqual({
      contact: {
        name: "Ana",
        phone: "+5548991023381",
        email: "ana@exemplo.com",
      },
      existingContactName: null,
      deal: { pipelineName: "Inbound", stageName: "Qualificação" },
      ignoredKeys: ["utm_source"],
      error: null,
    });
    expect(contacts.rows.size).toBe(0);
    expect(deals.rows.size).toBe(0);
    expect(webhooks.rows.get(webhook.id)?.receivedCount).toBe(0);
  });

  it("shows the entry stage when the stage picked is gone, and no deal in CONTACT", async () => {
    const gone = await setup({ stageId: null });
    expect((await gone.test(lead)).deal).toEqual({
      pipelineName: "Inbound",
      stageName: "Base",
    });
    const contactOnly = await setup({ mode: "CONTACT", stageId: null });
    expect((await contactOnly.test(lead)).deal).toBeNull();
  });

  it("names the contact it would reuse", async () => {
    const { test, contacts } = await setup();
    await contacts.create({
      accountId: "a",
      name: "Ana Souza",
      nameSource: "USER",
      email: "ana@exemplo.com",
      phone: null,
      tagIds: [],
      source: "MANUAL",
    });
    expect(await test(lead)).toMatchObject({
      existingContactName: "Ana Souza",
      error: null,
    });
  });

  it("tells the error the real submission would answer instead of failing", async () => {
    const unreachable = await setup();
    expect((await unreachable.test({ nome: "Ana", email: "nope" })).error).toBe(
      ErrorCodes.PIPELINE_WEBHOOK_CONTACT_UNREACHABLE,
    );

    const paused = await setup({ isActive: false });
    expect((await paused.test({})).error).toBe(
      ErrorCodes.PIPELINE_WEBHOOK_PAUSED,
    );

    const noReuse = await setup({ reuseContact: false });
    await noReuse.contacts.create({
      accountId: "a",
      name: "Ana",
      nameSource: "USER",
      email: "ana@exemplo.com",
      phone: null,
      tagIds: [],
      source: "MANUAL",
    });
    expect(await noReuse.test(lead)).toMatchObject({
      existingContactName: null,
      error: ErrorCodes.CONTACT_EMAIL_TAKEN,
    });

    const otherEmail = await setup();
    await otherEmail.contacts.create({
      accountId: "a",
      name: "Outra",
      nameSource: "USER",
      email: "outra@exemplo.com",
      phone: parsePhone("+5548991023381"),
      tagIds: [],
      source: "MANUAL",
    });
    expect((await otherEmail.test(lead)).error).toBe(
      ErrorCodes.CONTACT_PHONE_TAKEN,
    );
  });

  it("is 404 for another account's webhook", async () => {
    const { sut, webhook } = await setup();
    await expect(
      sut.execute({ accountId: "b", id: webhook.id, payload: lead }),
    ).rejects.toMatchObject({ code: ErrorCodes.PIPELINE_WEBHOOK_NOT_FOUND });
  });
});
