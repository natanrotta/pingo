import { userOrigin } from "@modules/activity/domain/value-object/actor";
import { InMemoryTagsRepository } from "@modules/contacts/test/in-memory-tags.repository";
import { InMemoryCustomFieldTemplatesRepository } from "@modules/custom-fields/test/in-memory-custom-field-templates.repository";
import { InMemoryLostReasonsRepository } from "@modules/pipeline/test/in-memory-lost-reasons.repository";
import { fakeDealHistory } from "@modules/pipeline/test/fake-deal-history";
import { boardWorld } from "@modules/pipeline/test/pipeline-world";
import { ErrorCodes } from "@shared/error/error-codes";
import { CreateDealUseCase } from "./create-deal.use-case";

const origin = userOrigin("u-1");

describe("CreateDealUseCase", () => {
  const setup = async () => {
    const world = await boardWorld();
    const tags = new InMemoryTagsRepository();
    const vip = tags.seed({ label: "VIP", color: "pink" });
    world.deals.tags.set(vip.id, { id: vip.id, label: "VIP", color: "pink" });
    const reasons = new InMemoryLostReasonsRepository();
    const price = reasons.seed({ label: "Preço" });
    const recorder = fakeDealHistory();
    const templates = new InMemoryCustomFieldTemplatesRepository();
    return {
      ...world,
      templates,
      tags,
      vip,
      reasons,
      price,
      recorder,
      sut: new CreateDealUseCase(
        world.deals,
        tags,
        reasons,
        world.pipelines,
        world.stages,
        recorder.history,
        templates,
      ),
    };
  };

  it("puts the contact in the stage picked, with the deal's tags, as a card", async () => {
    const { sut, pipelineId, base, vip } = await setup();
    const card = await sut.execute({
      accountId: "a",
      origin,
      pipelineId,
      contactId: "c1",
      stageId: base.id,
      status: "OPEN",
      tagIds: [vip.id],
    });
    expect(card).toMatchObject({
      stageId: base.id,
      status: "OPEN",
      contact: { id: "c1", name: "Ana" },
      dealTags: [{ id: vip.id, label: "VIP" }],
      lostReason: null,
    });
  });

  it("returns the value in cents, or null if omitted", async () => {
    const { sut, pipelineId, base, deals } = await setup();
    const input = {
      accountId: "a",
      origin,
      pipelineId,
      contactId: "c1",
      stageId: base.id,
      status: "OPEN" as const,
      tagIds: [],
    };
    const card = await sut.execute({
      ...input,
      valueCents: 150_000,
    });
    expect(card).toMatchObject({
      valueCents: 150_000,
    });
    expect(card).not.toHaveProperty("description");
    expect((await deals.findById("a", card.id))?.valueCents).toBe(150_000);
    expect(await sut.execute(input)).toMatchObject({
      valueCents: null,
    });
  });

  it("gives a contact one more deal in an origin where it has some already", async () => {
    const { sut, pipelineId, base, deals } = await setup();
    const input = {
      accountId: "a",
      origin,
      pipelineId,
      contactId: "c1",
      stageId: base.id,
      status: "OPEN" as const,
      tagIds: [],
    };
    const first = await sut.execute(input);
    const second = await sut.execute(input);

    expect(second.id).not.toBe(first.id);
    expect(
      (await deals.listByStage("a", base.id)).map((deal) => deal.id),
    ).toEqual([second.id, first.id]);
    expect(
      [...deals.rows.values()].filter((row) => row.contactId === "c1"),
    ).toHaveLength(2);
  });

  it("creates it lost in Concluído, with the label of the reason picked", async () => {
    const { sut, pipelineId, base, done, deals, price } = await setup();
    const card = await sut.execute({
      accountId: "a",
      origin,
      pipelineId,
      contactId: "c1",
      stageId: base.id,
      status: "LOST",
      lostReasonId: price.id,
      tagIds: [],
    });
    expect(card).toMatchObject({
      stageId: done.id,
      status: "LOST",
      lostReason: "Preço",
    });
    expect((await deals.findById("a", card.id))?.reopenStageId).toBe(base.id);
  });

  it("creates it lost with no reason, and ignores one on a won deal", async () => {
    const { sut, pipelineId, base, price } = await setup();
    const input = {
      accountId: "a",
      origin,
      pipelineId,
      contactId: "c1",
      stageId: base.id,
      tagIds: [],
    };
    expect(await sut.execute({ ...input, status: "LOST" })).toMatchObject({
      status: "LOST",
      lostReason: null,
    });
    expect(
      await sut.execute({ ...input, status: "WON", lostReasonId: price.id }),
    ).toMatchObject({ status: "WON", lostReason: null });
  });

  it("refuses a reason of another account, or a deleted one", async () => {
    const { sut, pipelineId, base, reasons, deals } = await setup();
    const input = {
      accountId: "a",
      origin,
      pipelineId,
      contactId: "c1",
      stageId: base.id,
      status: "LOST" as const,
      tagIds: [],
    };
    for (const reason of [
      reasons.seed({ accountId: "b", label: "Prazo" }),
      reasons.seed({ label: "Velho", deletedAt: new Date() }),
    ]) {
      await expect(
        sut.execute({ ...input, lostReasonId: reason.id }),
      ).rejects.toMatchObject({ statusCode: 404 });
    }
    expect(deals.rows.size).toBe(0);
  });

  it("refuses another account's tag, origin or contact", async () => {
    const { sut, pipelineId, base, tags, deals } = await setup();
    const foreign = tags.seed({ accountId: "b" });
    const input = {
      accountId: "a",
      origin,
      pipelineId,
      contactId: "c1",
      stageId: base.id,
      status: "OPEN" as const,
      tagIds: [foreign.id],
    };
    await expect(sut.execute(input)).rejects.toMatchObject({
      code: ErrorCodes.TAG_NOT_FOUND,
    });
    await expect(
      sut.execute({ ...input, tagIds: [], accountId: "b" }),
    ).rejects.toMatchObject({
      code: ErrorCodes.PIPELINE_NOT_FOUND,
    });
    deals.addContact({ id: "c9", accountId: "b" });
    await expect(
      sut.execute({ ...input, tagIds: [], contactId: "c9" }),
    ).rejects.toMatchObject({
      code: ErrorCodes.CONTACT_NOT_FOUND,
    });
    expect(deals.rows.size).toBe(0);
  });

  it("records the deal as created, with the names of the origin and the stage", async () => {
    const { sut, pipelineId, base, recorder } = await setup();
    const card = await sut.execute({
      accountId: "a",
      origin,
      pipelineId,
      contactId: "c1",
      stageId: base.id,
      status: "OPEN",
      tagIds: [],
    });
    expect(recorder.events).toEqual([
      expect.objectContaining({
        accountId: "a",
        dealId: card.id,
        contactId: "c1",
        type: "deal.created",
        origin,
        payload: {
          pipelineId,
          pipelineName: "Inbound",
          stageId: base.id,
          stageName: base.name,
        },
      }),
    ]);
  });

  it("records a deal created lost as created and then lost, two events", async () => {
    const { sut, pipelineId, base, price, recorder } = await setup();
    await sut.execute({
      accountId: "a",
      origin,
      pipelineId,
      contactId: "c1",
      stageId: base.id,
      status: "LOST",
      lostReasonId: price.id,
      tagIds: [],
    });
    const [created, lost] = recorder.events;
    expect(recorder.events).toHaveLength(2);
    expect(created).toMatchObject({ type: "deal.created" });
    expect(lost).toMatchObject({
      type: "deal.lost",
      payload: { reason: "Preço" },
    });
    expect(lost!.occurredAt!.getTime()).toBeGreaterThan(
      created!.occurredAt!.getTime(),
    );
  });

  it("makes it already with who it was given to, and says so after it was made", async () => {
    const { sut, pipelineId, base, recorder } = await setup();
    await sut.execute({
      accountId: "a",
      origin,
      pipelineId,
      contactId: "c1",
      stageId: base.id,
      status: "OPEN",
      tagIds: [],
      assignee: { type: "agent", agentId: "g-1" },
    });
    expect(recorder.events).toMatchObject([
      { type: "deal.created" },
      {
        type: "deal.assigned",
        payload: { to: { type: "agent", id: "g-1" }, from: null },
      },
    ]);
  });

  it("records nothing for a deal that was not made", async () => {
    const { sut, pipelineId, base, recorder } = await setup();
    await expect(
      sut.execute({
        accountId: "a",
        origin,
        pipelineId,
        contactId: "nobody",
        stageId: base.id,
        status: "OPEN",
        tagIds: [],
      }),
    ).rejects.toMatchObject({ code: ErrorCodes.CONTACT_NOT_FOUND });
    expect(recorder.events).toEqual([]);
  });

  it("creates it with the templates picked, or not at all while a required field is blank", async () => {
    const { sut, pipelineId, base, deals, templates } = await setup();
    const template = templates.seed({
      fields: [{ id: "due", label: "Prazo", type: "DATE", isRequired: true }],
    });
    const create = vi.spyOn(deals, "create");
    const input = {
      accountId: "a",
      origin,
      pipelineId,
      contactId: "c1",
      stageId: base.id,
      status: "OPEN" as const,
      tagIds: [],
    };
    const templateIds = [template.id];
    await expect(
      sut.execute({ ...input, customFields: { templateIds, values: {} } }),
    ).rejects.toMatchObject({ code: ErrorCodes.CUSTOM_FIELD_REQUIRED });
    expect(create).not.toHaveBeenCalled();

    await sut.execute({
      ...input,
      customFields: { templateIds, values: { due: "2026-12-31" } },
    });
    expect(create).toHaveBeenCalledWith(
      "a",
      expect.objectContaining({
        customFields: {
          templateIds,
          values: [{ fieldId: "due", value: "2026-12-31" }],
        },
      }),
    );
  });
});
