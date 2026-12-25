import {
  agentOrigin,
  userOrigin,
} from "@modules/activity/domain/value-object/actor";
import { fakeDealHistory } from "@modules/pipeline/test/fake-deal-history";
import { InMemoryDealNotesRepository } from "@modules/pipeline/test/in-memory-deal-notes.repository";
import { boardWorld } from "@modules/pipeline/test/pipeline-world";
import { ErrorCodes } from "@shared/error/error-codes";
import { AddDealNoteUseCase } from "./add-deal-note.use-case";

const setup = async () => {
  const { deals, pipelineId, base } = await boardWorld();
  const deal = (await deals.create("a", {
    pipelineId,
    stageId: base.id,
    contactId: "c1",
    tagIds: [],
  }))!;
  const notes = new InMemoryDealNotesRepository();
  const recorder = fakeDealHistory();
  const sut = new AddDealNoteUseCase(deals, notes, recorder.history);
  return { deal, notes, recorder, sut, pipelineId };
};

describe("AddDealNoteUseCase", () => {
  it("keeps the note with its author, and tells it without its text", async () => {
    const { deal, notes, recorder, sut, pipelineId } = await setup();
    const sdr = { type: "agent", id: "g1", name: "SDR", color: 2 } as const;
    notes.authors.set("g1", sdr);
    const origin = agentOrigin("g1");
    const note = await sut.execute({
      accountId: "a",
      dealId: deal.id,
      text: "Pediu proposta",
      origin,
    });
    expect(note).toMatchObject({ text: "Pediu proposta", author: sdr });
    expect(await notes.listByDeals("a", [deal.id], 10)).toHaveLength(1);
    expect(recorder.events).toEqual([
      expect.objectContaining({
        accountId: "a",
        type: "deal.note_added",
        dealId: deal.id,
        contactId: "c1",
        pipelineId,
        origin,
        occurredAt: new Date(note.createdAt),
        payload: { noteId: note.id },
      }),
    ]);
    expect(JSON.stringify(recorder.events)).not.toContain("proposta");
  });

  it("is 404 for another account's deal, writing nothing", async () => {
    const { deal, notes, recorder, sut } = await setup();
    const create = vi.spyOn(notes, "create");
    await expect(
      sut.execute({
        accountId: "b",
        dealId: deal.id,
        text: "x",
        origin: userOrigin("u1"),
      }),
    ).rejects.toMatchObject({ code: ErrorCodes.DEAL_NOT_FOUND });
    expect(create).not.toHaveBeenCalled();
    expect(recorder.events).toEqual([]);
  });
});
