import { PIPELINE_WEBHOOK_LIMITS } from "@pingo/shared-types";
import { webhookWorld } from "@modules/pipeline/test/pipeline-world";
import { ErrorCodes } from "@shared/error/error-codes";
import { fakeContentCipher } from "@test/mocks";
import { CreatePipelineWebhookUseCase } from "./create-pipeline-webhook.use-case";

describe("CreatePipelineWebhookUseCase", () => {
  const setup = async () => {
    const world = await webhookWorld();
    const cipher = fakeContentCipher();
    const vip = world.tags.seed({ label: "VIP" });
    const sut = new CreatePipelineWebhookUseCase(
      world.webhooks,
      world.pipelines,
      world.stages,
      world.tags,
      cipher,
      world.customTemplates,
    );
    const form = {
      accountId: "a",
      pipelineId: world.pipelineId,
      name: "Formulário do site",
      mode: "CONTACT_AND_DEAL" as const,
      stageId: world.qualify.id,
      fields: [
        { key: "nome", field: "name" as const },
        { key: "lead.telefone", field: "phone" as const },
      ],
      contactTagIds: [vip.id],
      dealTagIds: [vip.id],
      reuseContact: true,
      requireToken: false,
    };
    return { ...world, cipher, vip, sut, form };
  };

  const codeOf = (promise: Promise<unknown>) =>
    promise.then(
      () => null,
      (error: { code: string }) => error.code,
    );

  it("makes an active webhook with a public id of its own and no token", async () => {
    const { sut, form, webhooks } = await setup();
    const dto = await sut.execute(form);
    expect(dto).toMatchObject({
      pipelineId: form.pipelineId,
      name: "Formulário do site",
      mode: "CONTACT_AND_DEAL",
      stageId: form.stageId,
      fields: form.fields,
      isActive: true,
      token: null,
      receivedCount: 0,
    });
    expect(dto.publicId).toMatch(/^wh_[0-9A-Za-z]{16}$/);
    expect(webhooks.rows.get(dto.id)?.sealedToken).toBeNull();
  });

  it("makes a token when asked, stored sealed for its public id and shown to its owner", async () => {
    const { sut, form, webhooks } = await setup();
    const dto = await sut.execute({ ...form, requireToken: true });
    expect(dto.token).toMatch(/^whsec_[0-9A-Za-z]{24}$/);
    expect(webhooks.rows.get(dto.id)?.sealedToken).toBe(
      `sealed:pipeline-webhook:${dto.publicId}:${dto.token}`,
    );
  });

  it("keeps no stage in CONTACT", async () => {
    const { sut, form } = await setup();
    const dto = await sut.execute({ ...form, mode: "CONTACT" });
    expect(dto.stageId).toBeNull();
    expect(
      (await sut.execute({ ...form, mode: "CONTACT", stageId: undefined }))
        .stageId,
    ).toBeNull();
  });

  it("wants a stage of the pipeline other than Concluído in CONTACT_AND_DEAL", async () => {
    const { sut, form, done, base } = await setup();
    expect(await codeOf(sut.execute({ ...form, stageId: undefined }))).toBe(
      ErrorCodes.PIPELINE_STAGE_NOT_FOUND,
    );
    expect(
      await codeOf(
        sut.execute({
          ...form,
          stageId: "00000000-0000-4000-8000-000000000000",
        }),
      ),
    ).toBe(ErrorCodes.PIPELINE_STAGE_NOT_FOUND);
    expect(await codeOf(sut.execute({ ...form, stageId: done.id }))).toBe(
      ErrorCodes.DEAL_STATUS_STAGE_MISMATCH,
    );
    expect(await codeOf(sut.execute({ ...form, stageId: base.id }))).toBe(null);
  });

  it("refuses another account's pipeline and tags, and a mapping that reaches nobody", async () => {
    const { sut, form, tags } = await setup();
    expect(await codeOf(sut.execute({ ...form, accountId: "b" }))).toBe(
      ErrorCodes.PIPELINE_NOT_FOUND,
    );
    const theirs = tags.seed({ accountId: "b" });
    expect(
      await codeOf(sut.execute({ ...form, dealTagIds: [theirs.id] })),
    ).toBe(ErrorCodes.TAG_NOT_FOUND);
    expect(
      await codeOf(
        sut.execute({ ...form, fields: [{ key: "nome", field: "name" }] }),
      ),
    ).toBe(ErrorCodes.PIPELINE_WEBHOOK_INVALID_MAPPING);
    expect(
      await codeOf(
        sut.execute({
          ...form,
          fields: [
            { key: "a", field: "phone" },
            { key: "b", field: "phone" },
          ],
        }),
      ),
    ).toBe(ErrorCodes.PIPELINE_WEBHOOK_INVALID_MAPPING);
  });

  it("maps custom fields the account has, those of a deal only with a deal", async () => {
    const { sut, form, customTemplates } = await setup();
    const template = customTemplates.seed({ fields: [{ id: "city" }] });
    const line = {
      key: "cidade",
      kind: "contact" as const,
      templateId: template.id,
      fieldId: "city",
    };
    const fields = [...form.fields, line, { ...line, kind: "deal" as const }];
    expect((await sut.execute({ ...form, fields })).fields).toEqual(fields);
    expect(
      (await sut.execute({ ...form, mode: "CONTACT", fields })).fields,
    ).toEqual([...form.fields, line]);

    const codeFor = (extra: object) =>
      codeOf(
        sut.execute({
          ...form,
          fields: [...form.fields, { ...line, ...extra }],
        }),
      );
    const theirs = customTemplates.seed({ accountId: "b" });
    expect(await codeFor({ templateId: theirs.id })).toBe(
      ErrorCodes.CUSTOM_FIELD_TEMPLATE_NOT_FOUND,
    );
    expect(await codeFor({ fieldId: "gone" })).toBe(
      ErrorCodes.CUSTOM_FIELD_NOT_FOUND,
    );
    const archived = customTemplates.seed({
      isArchived: true,
      fields: [{ id: "x" }],
    });
    expect(await codeFor({ templateId: archived.id, fieldId: "x" })).toBeNull();
  });

  it("holds at most the limit per pipeline", async () => {
    const { sut, form } = await setup();
    for (let i = 0; i < PIPELINE_WEBHOOK_LIMITS.perPipeline; i++) {
      await sut.execute(form);
    }
    expect(await codeOf(sut.execute(form))).toBe(
      ErrorCodes.PIPELINE_WEBHOOK_LIMIT,
    );
  });
});
