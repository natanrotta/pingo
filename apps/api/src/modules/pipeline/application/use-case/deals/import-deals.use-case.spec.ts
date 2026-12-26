import { SYSTEM_ORIGIN } from "@modules/activity/domain/value-object/actor";
import { availableCapacity } from "@test/work-capacity";
import { userOrigin } from "@modules/activity/domain/value-object/actor";
import { InMemoryContactsRepository } from "@modules/contacts/test/in-memory-contacts.repository";
import { InMemoryTagsRepository } from "@modules/contacts/test/in-memory-tags.repository";
import { fakeDealHistory } from "@modules/pipeline/test/fake-deal-history";
import { boardWorld } from "@modules/pipeline/test/pipeline-world";
import { ErrorCodes } from "@shared/error/error-codes";
import { ImportDealsUseCase } from "./import-deals.use-case";

const origin = userOrigin("u-1", "import");

const setup = async () => {
  const world = await boardWorld();
  const recorder = fakeDealHistory();
  const contacts = new InMemoryContactsRepository(new InMemoryTagsRepository());
  /** In the base and on the deals' cards alike. */
  const person = async (name: string, accountId = "a") => {
    const contact = await contacts.create({
      accountId,
      name,
      nameSource: "USER",
      email: null,
      phone: null,
      tagIds: [],
      source: "MANUAL",
      origin: SYSTEM_ORIGIN,
    });
    world.deals.addContact({ id: contact.id, accountId, name });
    return contact.id;
  };
  const column = async () =>
    (await world.deals.listByStage("a", world.base.id)).map(
      (deal) => deal.contactId,
    );
  return {
    ...world,
    contacts,
    person,
    column,
    recorder,
    sut: new ImportDealsUseCase(
      availableCapacity,
      world.deals,
      contacts,
      world.pipelines,
      world.stages,
      recorder.history,
    ),
  };
};

describe("ImportDealsUseCase", () => {
  it("puts the picked contacts at the top of the stage, in the order given, skipping strangers", async () => {
    const { sut, pipelineId, base, person, column, deals } = await setup();
    const old = (await deals.create("a", {
      pipelineId,
      stageId: base.id,
      contactId: "c1",
      tagIds: [],
    }))!;
    const ana = await person("Ana");
    const bia = await person("Bia");
    const other = await person("Caio", "b");

    const result = await sut.execute({
      origin,
      accountId: "a",
      pipelineId,
      stageId: base.id,
      contactIds: [bia, ana, other],
    });

    expect(result).toEqual({ created: 2 });
    expect(await column()).toEqual([bia, ana, old.contactId]);
  });

  it("takes every contact the filter matches, and a contact already there gets one more deal", async () => {
    const { sut, pipelineId, base, person, column } = await setup();
    const ana = await person("Ana Souza");
    await person("Bruno");
    const again = await person("Ana Lima");
    await sut.execute({
      origin,
      accountId: "a",
      pipelineId,
      stageId: base.id,
      contactIds: [again],
    });

    const result = await sut.execute({
      origin,
      accountId: "a",
      pipelineId,
      stageId: base.id,
      filter: { search: "ana", tagMatch: "any" },
    });

    expect(result).toEqual({ created: 2 });
    expect(await column()).toEqual([ana, again, again]);
  });

  it("records one created deal per contact, each in its own job, as an import", async () => {
    const { sut, pipelineId, base, person, recorder, deals } = await setup();
    const ana = await person("Ana");
    const bia = await person("Bia");
    await sut.execute({
      origin,
      accountId: "a",
      pipelineId,
      stageId: base.id,
      contactIds: [ana, bia],
    });
    const { events } = recorder;
    expect(events.map((event) => event.contactId)).toEqual([ana, bia]);
    // One mass operation: every deal has its line, all of the same batch.
    const [batch] = events.map((event) => event.origin.batchId);
    expect(batch).toEqual(expect.any(String));
    for (const event of events) {
      expect(deals.rows.get(event.dealId!)?.contactId).toBe(event.contactId);
      expect(event).toMatchObject({
        type: "deal.created",
        origin: {
          actor: { type: "user", userId: "u-1" },
          source: "import",
          batchId: batch,
        },
        payload: {
          pipelineId,
          pipelineName: "Inbound",
          stageId: base.id,
          stageName: base.name,
        },
      });
    }
  });

  it("refuses Concluído, a stage of another origin and an origin of another account", async () => {
    const { sut, pipelineId, done, person } = await setup();
    const ana = await person("Ana");
    await expect(
      sut.execute({
        origin,
        accountId: "a",
        pipelineId,
        stageId: done.id,
        contactIds: [ana],
      }),
    ).rejects.toMatchObject({ code: ErrorCodes.DEAL_STATUS_STAGE_MISMATCH });
    await expect(
      sut.execute({
        origin,
        accountId: "a",
        pipelineId,
        stageId: "00000000-0000-4000-8000-000000000000",
        contactIds: [ana],
      }),
    ).rejects.toMatchObject({ code: ErrorCodes.PIPELINE_STAGE_NOT_FOUND });
    await expect(
      sut.execute({
        origin,
        accountId: "b",
        pipelineId,
        stageId: done.id,
        contactIds: [ana],
      }),
    ).rejects.toMatchObject({ code: ErrorCodes.PIPELINE_NOT_FOUND });
  });
});
