import { PIPELINE_WEBHOOK_LIMITS } from "@pingo/shared-types";
import { webhookWorld } from "@modules/pipeline/test/pipeline-world";
import { ErrorCodes } from "@shared/error/error-codes";
import { fakeContentCipher } from "@test/mocks";
import { CreatePipelineWebhookUseCase } from "./create-pipeline-webhook.use-case";
import { UpdatePipelineWebhookUseCase } from "./update-pipeline-webhook.use-case";

describe("UpdatePipelineWebhookUseCase", () => {
  const setup = async () => {
    const world = await webhookWorld();
    const cipher = fakeContentCipher();
    const deps = [
      world.webhooks,
      world.pipelines,
      world.stages,
      world.tags,
      cipher,
    ] as const;
    const create = new CreatePipelineWebhookUseCase(
      ...deps,
      world.customTemplates,
    );
    const sut = new UpdatePipelineWebhookUseCase(
      ...deps,
      world.customTemplates,
    );
    const form = {
      name: "Site",
      mode: "CONTACT_AND_DEAL" as const,
      stageId: world.qualify.id,
      fields: [{ key: "email", field: "email" as const }],
      contactTagIds: [],
      dealTagIds: [],
      reuseContact: true,
      requireToken: true,
    };
    const made = await create.execute({
      ...form,
      accountId: "a",
      pipelineId: world.pipelineId,
    });
    const group = await world.groups.ensureDefault("a");
    const other = await world.pipelines.create("a", {
      groupId: group.id,
      name: "Outbound",
    });
    return { ...world, cipher, create, sut, form, made, other };
  };

  const codeOf = (promise: Promise<unknown>) =>
    promise.then(
      () => null,
      (error: { code: string }) => error.code,
    );

  it("saves the custom fields mapped, and refuses one that is gone", async () => {
    const { sut, form, made, customTemplates } = await setup();
    const template = customTemplates.seed({ fields: [{ id: "city" }] });
    const line = {
      key: "cidade",
      kind: "deal" as const,
      templateId: template.id,
      fieldId: "city",
    };
    const input = { ...form, accountId: "a", id: made.id };
    const fields = [...form.fields, line];
    expect((await sut.execute({ ...input, fields })).fields).toEqual(fields);
    customTemplates.rows.delete(template.id);
    expect(await codeOf(sut.execute({ ...input, fields }))).toBe(
      ErrorCodes.CUSTOM_FIELD_TEMPLATE_NOT_FOUND,
    );
  });

  it("saves the whole form and keeps the public id and the token", async () => {
    const { sut, form, made } = await setup();
    const dto = await sut.execute({
      ...form,
      accountId: "a",
      id: made.id,
      name: "Site novo",
      mode: "CONTACT",
      reuseContact: false,
    });
    expect(dto).toMatchObject({
      id: made.id,
      publicId: made.publicId,
      name: "Site novo",
      mode: "CONTACT",
      stageId: null,
      reuseContact: false,
      token: made.token,
    });
  });

  it("clears the token when it is no longer required, and makes a new one when it is again", async () => {
    const { sut, form, made, webhooks } = await setup();
    const off = await sut.execute({
      ...form,
      accountId: "a",
      id: made.id,
      requireToken: false,
    });
    expect(off.token).toBeNull();
    expect(webhooks.rows.get(made.id)?.sealedToken).toBeNull();
    const on = await sut.execute({ ...form, accountId: "a", id: made.id });
    expect(on.token).toMatch(/^whsec_/);
    expect(on.token).not.toBe(made.token);
  });

  it("moves it to another pipeline of the account, checking the stage there", async () => {
    const { sut, form, made, other } = await setup();
    expect(
      await codeOf(
        sut.execute({
          ...form,
          accountId: "a",
          id: made.id,
          pipelineId: other.pipeline.id,
        }),
      ),
    ).toBe(ErrorCodes.PIPELINE_STAGE_NOT_FOUND);
    const base = other.stages.find(({ kind }) => kind === "ENTRY")!;
    const moved = await sut.execute({
      ...form,
      accountId: "a",
      id: made.id,
      pipelineId: other.pipeline.id,
      stageId: base.id,
    });
    expect(moved).toMatchObject({
      pipelineId: other.pipeline.id,
      stageId: base.id,
      publicId: made.publicId,
    });
  });

  it("counts a move like a create in the pipeline it goes to", async () => {
    const { sut, create, form, made, other } = await setup();
    for (let i = 0; i < PIPELINE_WEBHOOK_LIMITS.perPipeline; i++) {
      await create.execute({
        ...form,
        mode: "CONTACT",
        accountId: "a",
        pipelineId: other.pipeline.id,
      });
    }
    expect(
      await codeOf(
        sut.execute({
          ...form,
          mode: "CONTACT",
          accountId: "a",
          id: made.id,
          pipelineId: other.pipeline.id,
        }),
      ),
    ).toBe(ErrorCodes.PIPELINE_WEBHOOK_LIMIT);
  });

  it("finds nothing of another account, nor a pipeline of another account", async () => {
    const { sut, form, made } = await setup();
    expect(
      await codeOf(sut.execute({ ...form, accountId: "b", id: made.id })),
    ).toBe(ErrorCodes.PIPELINE_WEBHOOK_NOT_FOUND);
    expect(
      await codeOf(
        sut.execute({
          ...form,
          accountId: "a",
          id: made.id,
          pipelineId: "00000000-0000-4000-8000-000000000000",
        }),
      ),
    ).toBe(ErrorCodes.PIPELINE_NOT_FOUND);
  });
});
