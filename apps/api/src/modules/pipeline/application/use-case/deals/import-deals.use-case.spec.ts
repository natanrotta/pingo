import { InMemoryContactsRepository } from "@modules/contacts/test/in-memory-contacts.repository";
import { InMemoryTagsRepository } from "@modules/contacts/test/in-memory-tags.repository";
import { boardWorld } from "@modules/pipeline/test/pipeline-world";
import { ErrorCodes } from "@shared/error/error-codes";
import { ImportDealsUseCase } from "./import-deals.use-case";

const setup = async () => {
  const world = await boardWorld();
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
    sut: new ImportDealsUseCase(world.deals, contacts),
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
      accountId: "a",
      pipelineId,
      stageId: base.id,
      contactIds: [again],
    });

    const result = await sut.execute({
      accountId: "a",
      pipelineId,
      stageId: base.id,
      filter: { search: "ana", tagMatch: "any" },
    });

    expect(result).toEqual({ created: 2 });
    expect(await column()).toEqual([ana, again, again]);
  });

  it("refuses Concluído, a stage of another origin and an origin of another account", async () => {
    const { sut, pipelineId, done, person } = await setup();
    const ana = await person("Ana");
    await expect(
      sut.execute({
        accountId: "a",
        pipelineId,
        stageId: done.id,
        contactIds: [ana],
      }),
    ).rejects.toMatchObject({ code: ErrorCodes.DEAL_STATUS_STAGE_MISMATCH });
    await expect(
      sut.execute({
        accountId: "a",
        pipelineId,
        stageId: "00000000-0000-4000-8000-000000000000",
        contactIds: [ana],
      }),
    ).rejects.toMatchObject({ code: ErrorCodes.PIPELINE_STAGE_NOT_FOUND });
    await expect(
      sut.execute({
        accountId: "b",
        pipelineId,
        stageId: done.id,
        contactIds: [ana],
      }),
    ).rejects.toMatchObject({ code: ErrorCodes.PIPELINE_NOT_FOUND });
  });
});
